import {
	readCrossCuttingSatellites,
	reconcileCrossCuttingSatellites,
} from './cross-cutting-satellites'
import { readCarriedSatellites, reconcileCarriedSatellites } from './function-satellites'
import { writesToInstance } from './writes-to-instance'

import { toRef } from '@dialecte/core/helpers'

import { assertRootOutsideCopy, droppedFamilies } from '@/v2019C1/extensions/lifecycle/copy'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import {
	acceptedRefIds,
	collisionOverrides,
	firstTimeGroups,
	firstTimeReportInstance,
	followsSource,
	groupsForInstance,
	reportInstanceById,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { nameMatchingOf } from '@/v2019C1/extensions/lifecycle/engine/name-match-of'
import {
	offerRootByName,
	stampNameMatchedRoot,
} from '@/v2019C1/extensions/lifecycle/engine/name-match-root'
import { reconcile } from '@/v2019C1/extensions/lifecycle/engine/reconcile'
import { resolveRemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import { repointAddedReferences } from '@/v2019C1/extensions/lifecycle/engine/repoint-added-references'
import {
	foreignScopeResolver,
	resolveFsdInstances,
	scopeOfInstance,
} from '@/v2019C1/extensions/lifecycle/instance'
import { resolveTargetStructure } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { placeFunction as instantiateFsd } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/fsd'
import {
	landGroundedTerminals,
	placeTemplateLevels,
	readTemplateLevels,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import {
	assertRevisionBaseFits,
	scenarioPolicy,
} from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction'

import type { ReconcileFsdParams } from './fsd.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { AppliedFunction } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type {
	AcceptedIds,
	CollisionOverrides,
} from '@/v2019C1/extensions/lifecycle/engine/decide.types'
import type { DecisionGroup, DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * The recipe of `tx.lifecycle.update.fsd` (which then releases what it wrote, see `public-recipes.ts`) — reconcile a project against a (possibly newer) FSD.
 *
 * Unifies instantiate and update (instantiate is the first-time case of update):
 *  - no instance under `targetParent` -> instantiate fresh (`tx.lifecycle.instantiate.fsd`);
 *  - one or more instances (elements whose `templateUuid` equals the source
 *    function's `uuid`) -> reconcile the updated template ONTO EACH.
 *
 * The standard allows several instances of one template under one anchor. The
 * `report` + `decisions` are passed through, and each instance is gated by ONLY
 * its own groups (partitioned by `instanceScopeId`) so the user can update a
 * SUBSET. Both the FSD surface and the ASD composed-function cascade drive it this way.
 * Returns its roots, each saying how (`placed` for a first placement, `reconciled` for a matched instance). Given
 * decisions, only those it wrote to (a change of it accepted, or its file reference brought to the newer revision);
 * without decisions it writes everything the template brings and returns every instance it matched.
 */
export async function fsd(
	tx: Core.Transaction<Config>,
	params: ReconcileFsdParams,
): Promise<AppliedFunction[]> {
	const { sourceQuery, functionRef, targetParent, scenario, report, decisions, keepNameTypesFrom } =
		params

	// a SubFunction is the root of a copy only: the scenarios placing a template refuse it as `report` and `apply` do
	if (scenario !== 'copy') assertRootOutsideCopy({ verb: 'fsd', ref: functionRef })
	const { uuid: sourceUuid } = await sourceQuery.getAttributes(functionRef)
	assertRevisionBaseFits({ verb: 'fsd', scenario, baseQuery: params.baseQuery })
	const policy = scenarioPolicy({ scenario, placesFresh: params.placesFresh })
	const { matchKey, identityMode, bumpsCollisions, namesFollow } = policy
	const removalBase =
		params.removalBase ??
		(await resolveRemovalBase({
			policy,
			sourceQuery,
			baseQuery: params.baseQuery,
			target: tx,
			within: functionRef,
		}))
	// the instances the scope reaches, as the report read them; a miss reads here as a first placement: the entry refused it
	const found = await resolveFsdInstances(tx, {
		scope: params.scope ?? { kind: 'whole' },
		scopeCache: params.scopeCache ?? new Map(),
		anchor: targetParent,
		sourceUuid,
		policy,
		matchKey,
	})
	// an element of the project carrying the function's own uuid is reconciled where it sits, even outside the scope
	if (found.kind === 'kept') {
		return reconcileWhereKept(tx, { params: { ...params, removalBase }, elements: found.elements })
	}
	// a function the template gained: the project's own of its name under its parent, matched as the report offered
	const gainedOffer =
		found.kind === 'first-placement' &&
		params.matchesGainedByName &&
		params.matchesByName !== false &&
		!params.resolvePlacement
			? await offerRootByName(tx, {
					sourceQuery,
					rootRef: functionRef,
					parent: targetParent,
					nameMatching: nameMatchingOf({
						scenario,
						instance: targetParent,
						decisionMappings: params.decisionMappings,
					}),
				})
			: undefined
	const instances: readonly AnyTrackedRecord[] =
		found.kind === 'matched' ? found.instances : gainedOffer?.paired ? [gainedOffer.paired] : []

	if (instances.length === 0) {
		// first-time = one added group; gate the whole instantiate on its acceptance — the groups of
		// this place when the report lists the placement per place
		const placedFor = params.placedFor ?? targetParent
		const placementGroups = firstTimeGroups(report, { placedFor })
		const gate = decisions ? acceptedRefIds({ groups: placementGroups, decisions }) : undefined
		const gateOverrides = decisions
			? collisionOverrides({ groups: placementGroups, decisions })
			: undefined
		if (gate && !gate.sourceIds.has(functionRef.id)) return []
		const { functionRef: root, cloneMappings } = await instantiateFsd(tx, {
			sourceQuery,
			functionRef,
			targetParent,
			scenario,
			overrides: gateOverrides,
			keepNameTypesFrom,
			decisionMappings: params.decisionMappings,
			resolvePlacement: params.resolvePlacement,
			partOfTemplate: params.partOfTemplate,
			// a copy: the references leaving it whose group the consumer skipped
			droppedReferences: droppedFamilies({ groups: report ? allGroups(report) : [], decisions }),
		})
		// what the function names outside it lands on what the project holds for it (an IED's logical node)
		if (params.redirectMappings?.length) {
			await repointAddedReferences(tx, {
				cloneMappings,
				instanceRootRef: root,
				matchKey,
				redirectMappings: params.redirectMappings,
			})
		}
		// annotate the first-time instance's report nodes with what each source element became
		const firstTime = firstTimeReportInstance(report, {
			sourceRootId: functionRef.id,
			placedFor,
		})
		if (firstTime)
			annotateInstance({ reportInstance: firstTime, added: sourceToTargetMap(cloneMappings) })
		return [{ ref: root, placement: 'placed' }]
	}

	// the instances this write reconciled: one it wrote nothing to (see `writesToInstance`) is not returned
	const reconciled: AppliedFunction[] = []
	// the template's levels, read once: where they land for each instance is read from it
	const templateLevels = await readTemplateLevels(sourceQuery)
	for (const instance of instances) {
		const instanceRef = toRef(instance) as Scl.Ref<'Function'> | Scl.Ref<'SubFunction'>
		const instanceGroups = groupsForInstance(report, instance.id)
		const { instanceAccepted, instanceOverrides } = gateFor({ instanceGroups, decisions })

		// the function matched with the project's own takes the template's lineage
		if (gainedOffer?.paired)
			await stampNameMatchedRoot(tx, { sourceQuery, rootRef: functionRef, matched: instance })

		// the satellites as the report read them, before the reconcile below changes the instance
		const carried = await readCarriedSatellites(tx, {
			templateLevels,
			sourceQuery,
			functionRef,
			instanceRef: instance,
			matchKey,
			removalBase,
			decisionMappings: params.decisionMappings,
			selection: params.selection,
		})
		const crossCutting = await readCrossCuttingSatellites(tx, {
			sourceQuery,
			primaryRef: functionRef,
			instancePrimaryRef: toRef(instance) as Scl.Ref<Scl.ElementsOf>,
			matchKey,
			removalBase,
			selection: params.selection,
			scope: carried.scope,
		})

		const { cloneMappings: reconcileMappings } = await reconcile(tx, {
			sourceQuery,
			sourceRootRef: functionRef,
			instanceRootRef: instance,
			accepted: instanceAccepted,
			overrides: instanceOverrides,
			keepNameTypesFrom,
			matchKey,
			identityMode,
			bumpsCollisions,
			removalBase,
			namesFollow,
			placeholderLineages: params.placeholderLineages,
			notSelected: params.selection?.leftOut,
			nameMatching: nameMatchingOf({
				scenario,
				enabled: params.matchesByName,
				instance,
				decisionMappings: params.decisionMappings,
			}),
		})
		// an element the instances share (a category) holds one reference per instance: this one
		// reconciles its own, as the project stands once the earlier instances are updated
		const resolveForeignScope = foreignScopeResolver(tx, {
			instanceRootRef: instance,
			sourceUuid,
			matchKey,
		})
		// carried satellites (e.g. FunctionCategory) travel with the function group
		const carriedMappings = await reconcileCarriedSatellites(tx, {
			sourceQuery,
			reading: carried,
			// a category the template gained is written where this instance sits, not where the update was started from
			targetParent: instanceRef,
			accepted: instanceAccepted,
			matchKey,
			identityMode,
			bumpsCollisions,
			removalBase,
			namesFollow,
			placeholderLineages: params.placeholderLineages,
			decisionMappings: params.decisionMappings,
			resolveForeignScope,
			selection: params.selection,
		})
		// a variable or a behaviour description the template gained is written where this instance sits
		const instanceStructure = await resolveTargetStructure(tx, instanceRef)
		// cross-cutting satellites (Variable / BehaviorDescription applying to any subtree element)
		const cross = await reconcileCrossCuttingSatellites(tx, {
			sourceQuery,
			reading: crossCutting,
			structure: instanceStructure,
			accepted: instanceAccepted,
			matchKey,
			identityMode,
			bumpsCollisions,
			removalBase,
			namesFollow,
			placeholderLineages: params.placeholderLineages,
			resolveForeignScope,
			selection: params.selection,
		})
		// a terminal this instance gained on the predefined grounded node names the grounded node of its level
		await landGroundedTerminals(tx, {
			sourceQuery,
			cloneMappings: reconcileMappings,
			placedLevels: placeTemplateLevels({ levels: templateLevels, structure: instanceStructure }),
		})
		// carry the report->applied correlation onto this instance's report nodes
		const addedMappings = [...reconcileMappings, ...carriedMappings, ...cross.cloneMappings]
		// the references this instance gained may point outside the subtree they were added with:
		// at another element added here, or at an element the instance already holds
		await repointAddedReferences(tx, {
			cloneMappings: addedMappings,
			instanceRootRef: instance,
			matchKey,
			redirectMappings: [...cross.redirectMappings, ...(params.redirectMappings ?? [])],
		})
		const reportInstance = reportInstanceById(report, instance.id)
		if (reportInstance) {
			annotateInstance({ reportInstance, added: sourceToTargetMap(addedMappings) })
		}
		// the instance now holds this revision of its template: its own reference names it (a function placed as part
		// of a larger template records that template's file, not its own)
		const provenance =
			policy.writesProvenance &&
			!params.partOfTemplate &&
			followsSource({ groups: instanceGroups, decisions })
				? await writeProvenance(tx, {
						sourceQuery,
						target: { anchor: 'function', root: instanceRef },
					})
				: undefined
		if (writesToInstance({ accepted: instanceAccepted, provenanceChanged: provenance?.changed })) {
			reconciled.push({ ref: instanceRef, placement: 'reconciled' })
		}
	}

	return reconciled
}

/**
 * Reconcile the elements of the project carrying the function's uuid where each sits: the update, run from its
 * parent, scoped to it.
 */
async function reconcileWhereKept(
	tx: Core.Transaction<Config>,
	context: { params: ReconcileFsdParams; elements: readonly AnyTrackedRecord[] },
): Promise<AppliedFunction[]> {
	const { params, elements } = context
	const reconciled: AppliedFunction[] = []
	for (const element of elements) {
		if (!element.parent) continue
		const where = await fsd(tx, {
			...params,
			targetParent: toRef(element.parent) as Scl.Ref<Scl.ElementsOf>,
			scope: scopeOfInstance({ record: element }),
			placesFresh: false,
			resolvePlacement: false,
		})
		reconciled.push(...where)
	}
	return reconciled
}

/**
 * The gate for one instance: with `decisions`, derive it from ONLY that instance's
 * groups (source ids are unique within one instance); without, apply everything
 * (fast track).
 */
function gateFor(params: { instanceGroups: DecisionGroup[]; decisions: DecisionMap | undefined }): {
	instanceAccepted: AcceptedIds | undefined
	instanceOverrides: CollisionOverrides | undefined
} {
	const { instanceGroups, decisions } = params
	if (!decisions) return { instanceAccepted: undefined, instanceOverrides: undefined }
	return {
		instanceAccepted: acceptedRefIds({ groups: instanceGroups, decisions }),
		instanceOverrides: collisionOverrides({ groups: instanceGroups, decisions }),
	}
}
