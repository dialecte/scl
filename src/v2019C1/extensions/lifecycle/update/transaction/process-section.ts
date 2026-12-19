import { asd as updateAsd } from './asd'
import { fsd as updateFsd } from './fsd'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { acceptedRefIds, groupsForInstance } from '@/v2019C1/extensions/lifecycle/engine/decide'
import { deleteDropped } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import { repointAddedReferences } from '@/v2019C1/extensions/lifecycle/engine/repoint-added-references'
import { readsApplicationOutside, WHOLE_SSD_SCOPE } from '@/v2019C1/extensions/lifecycle/instance'
import {
	findDroppedPrimaries,
	readTemplatePrimaries,
	resolvePrimaryParentsOfEach,
	reconcileTopologyFrame,
	landGroundedTerminals,
} from '@/v2019C1/extensions/lifecycle/layers/topology'

import type { WrittenApplications } from './asd.types'
import type {
	IsHeldOutsideParams,
	UpdateProcessSectionParams,
	WritePrimaryMovesParams,
} from './process-section.types'
import type { Scl, Config } from '@/v2019C1/config'
import type {
	AppliedFunction,
	AppliedInstance,
} from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type * as Core from '@dialecte/core'

/**
 * Reconcile the instances of a process section (a substation scope and what it holds) the project already holds with
 * a newer revision of it: the topology frame's own content first (BayType, equipment, attributes), then the
 * applications and functions each instance holds that the revision dropped, then each Application through
 * `update.asd` (cascading to its composed Functions) and each standalone Function through `update.fsd`, a primary the
 * revision gained placed once per instance of the unit; last, the references the frame gained repointed and its
 * terminals on the predefined grounded node landed. `report` + `decisions` gate every write, partitioned per instance.
 * Records no provenance: the caller does.
 */
export async function updateProcessSection(
	tx: Core.Transaction<Config>,
	params: UpdateProcessSectionParams,
): Promise<WrittenApplications> {
	const {
		sourceQuery,
		targetParent,
		scenario,
		report,
		decisions,
		keepNameTypesFrom,
		scope,
		policy,
		removalBase,
	} = params
	const { root } = scope
	const templateScope = params.templateScope ?? WHOLE_SSD_SCOPE
	const scopeCache = params.scopeCache ?? new Map<string, boolean>()
	const { applications: applicationRefs, standaloneFunctions } = params.reconcilables
	const { matchKey, identityMode, bumpsCollisions, namesFollow } = policy

	const applications: AppliedInstance<'Application'>[] = []
	const functions: AppliedFunction[] = []

	// the template side of every primary, read once for every pass below: the template is not written
	const templatePrimaries = await readTemplatePrimaries(sourceQuery, {
		refs: [...applicationRefs, ...standaloneFunctions],
	})
	const templateApplications = templatePrimaries.slice(0, applicationRefs.length)
	const templateFunctions = templatePrimaries.slice(applicationRefs.length)
	// what each pass resolves the primaries against: the project as it is when the pass runs
	const resolution = {
		anchor: targetParent,
		unitId: root.id,
		matchKey,
		scope: templateScope.primaries,
		scopeCache,
		gainedIn: params.gainedIn,
	}

	// reconcile the topology frame's OWN content (BayType/equipment/attrs) before the fn/app
	// cascade; the fn/app tags are a boundary, so the cascade below owns them. Each frame
	// instance is gated by ONLY its own decision groups (from report.ssd) in the full track.
	const { additions: frameAdditions, instanceLevelsList } = await reconcileTopologyFrame(tx, {
		sourceQuery,
		scopeRef: root,
		scenario,
		matchesByName: params.matchesByName,
		matchKey,
		identityMode,
		bumpsCollisions,
		removalBase,
		namesFollow,
		placeholderLineages: params.placeholderLineages,
		report,
		decisions,
		frameScope: templateScope.frames,
		scopeCache,
		decisionMappings: params.decisionMappings,
		leftOut: scope.leftOut,
		// a held primary the revision puts on another level moves there once the frame added what it lands in, before
		// the frame's removals: a removed level never takes it
		beforeRemovals: async function movePrimaries({ instanceRootRef, instanceLevels, added }) {
			// read per frame instance: the frame and the instances before this one wrote since
			const placements = await resolvePrimaryParentsOfEach(tx, {
				...resolution,
				primaries: templatePrimaries,
				instanceLevelsList: [instanceLevels],
				withMoves: true,
			})
			for (const placement of placements) {
				await writePrimaryMoves(tx, {
					moves: placement.moves,
					report,
					decisions,
					frameAdditions: [{ instanceRootRef, cloneMappings: [...added] }],
				})
			}
		},
	})

	// the applications and functions each instance holds that the newer template no longer does: the update
	// replaces the unit's applications, so a dropped one goes — gated on the removal its report announced
	for (const { instanceRootRef } of frameAdditions) {
		const dropped = await findDroppedPrimaries(tx, {
			sourceQuery,
			scopeRef: root,
			frameInstance: instanceRootRef,
			matchKey,
			removalBase,
			leftOut: scope.leftOut,
			primaryTargets: templateScope.owned,
		})
		const accepted = decisions
			? acceptedRefIds({ groups: groupsForInstance(report, instanceRootRef.id ?? ''), decisions })
			: undefined
		await deleteDropped(tx, { dropped, accepted })
	}

	// the moves are written: the loops read where each primary is placed, not where it moves
	const applicationPlacements = await resolvePrimaryParentsOfEach(tx, {
		...resolution,
		primaries: templateApplications,
		instanceLevelsList,
		withMoves: false,
	})
	for (const [position, applicationRef] of applicationRefs.entries()) {
		const placement = applicationPlacements[position]
		// one application in, one placement out
		if (!placement) {
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `Application "${applicationRef.id}" was resolved to nothing`,
			})
		}
		// an application the project holds only above the scope, composing a function in it: its functions are reconciled,
		// it is read, never written or placed (Q1)
		const readOnly = await isHeldOutside(tx, {
			placement,
			templateScope,
			sourceQuery,
			applicationRef,
			scopeCache,
			policy,
		})
		const places = readOnly ? [{ parent: targetParent }] : placement.places
		for (const { parent, placedFor } of places) {
			// its level was left out: so is it (the report made it depend on that level)
			if (!parent) continue
			const result = await updateAsd(tx, {
				sourceQuery,
				applicationRef,
				targetParent: parent,
				placedFor,
				// a gained application is a fresh one in each instance, whatever another instance holds
				scenario,
				matchesByName: params.matchesByName,
				placesFresh: placement.gained && !readOnly,
				removalBase,
				placeholderLineages: params.placeholderLineages,
				// placed as part of the substation template: its provenance is the document's
				partOfTemplate: true,
				report,
				decisions,
				keepNameTypesFrom,
				scope: templateScope.primaries,
				scopeCache,
				redirectMappings: params.redirectMappings,
				decisionMappings: params.decisionMappings,
				// the scope's standalone functions: one an application stops composing is updated as such
				standaloneFunctions,
			})
			applications.push(...result.applications)
			functions.push(...result.functions)
		}
	}

	// read after the applications: updating them writes the functions they compose
	const functionPlacements = await resolvePrimaryParentsOfEach(tx, {
		...resolution,
		primaries: templateFunctions,
		instanceLevelsList,
		withMoves: false,
	})
	for (const [position, functionRef] of standaloneFunctions.entries()) {
		const placement = functionPlacements[position]
		// one function in, one placement out
		if (!placement) {
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `Function "${functionRef.id}" was resolved to nothing`,
			})
		}
		for (const { parent, placedFor } of placement.places) {
			if (!parent) continue
			const updated = await updateFsd(tx, {
				sourceQuery,
				functionRef,
				targetParent: parent,
				placedFor,
				scenario,
				matchesByName: params.matchesByName,
				placesFresh: placement.gained,
				// a function the template gained is matched with the project's own of its name, as the report offered
				matchesGainedByName: true,
				removalBase,
				placeholderLineages: params.placeholderLineages,
				partOfTemplate: true,
				report,
				decisions,
				keepNameTypesFrom,
				scope: templateScope.primaries,
				scopeCache,
				redirectMappings: params.redirectMappings,
				decisionMappings: params.decisionMappings,
			})
			functions.push(...updated)
		}
	}

	// the references the frame gained can point at anything the cascade placed above; a terminal it gained on the
	// predefined grounded node names the grounded node of its level in that instance
	for (const [index, { instanceRootRef, cloneMappings }] of frameAdditions.entries()) {
		await repointAddedReferences(tx, {
			cloneMappings,
			instanceRootRef,
			matchKey,
			redirectMappings: params.redirectMappings,
		})
		const placedLevels = new Map([
			...(instanceLevelsList[index] ?? []),
			[root.id, toRef(instanceRootRef) as Scl.Ref<Scl.ElementsOf>],
		])
		await landGroundedTerminals(tx, { sourceQuery, cloneMappings, placedLevels })
	}

	return { applications, functions }
}

/**
 * Move each accepted held instance of a primary to the level the revision puts it on (the level of the project, or the
 * one the frame just added for a gained level), the same record: the commit's steps make what names it follow and wrap
 * an application in the level's Private. Without decisions every move is written; a skipped one writes nothing.
 */
async function writePrimaryMoves(
	tx: Core.Transaction<Config>,
	params: WritePrimaryMovesParams,
): Promise<void> {
	const { moves, report, decisions, frameAdditions } = params
	for (const move of moves) {
		const instanceId = move.instance.id ?? ''
		// the move is the root's group of the primary's report instance: its decision, else its suggested action;
		// with decisions, a move the report never listed is not written (nobody decided it)
		const group = report
			? groupsForInstance(report, instanceId).find((candidate) => candidate.change === 'moved')
			: undefined
		const accepted = decisions
			? group !== undefined && (decisions.get(group.id) ?? group.suggestedAction) === 'accept'
			: true
		if (!accepted) continue
		const added = frameAdditions
			.find((addition) => addition.instanceRootRef.id === move.placedFor.id)
			?.cloneMappings.find((mapping) => mapping.source.id === move.toSource.id)?.target
		const parent = move.to ?? added
		// the move into a gained level depends on its addition: the decisions are checked before anything is written
		if (!parent) {
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `the move of ${move.instance.tagName} "${instanceId}" found no level ${move.toSource.tagName} "${move.toSource.id}" to move into`,
			})
		}
		await tx.any.move(move.instance, { parent: parent as Scl.Ref<Scl.ElementsOf> })
	}
}

/** Whether a gained application of the template is held by the project only outside a scoped update (Q1). */
async function isHeldOutside(
	tx: Core.Transaction<Config>,
	params: IsHeldOutsideParams,
): Promise<boolean> {
	const { placement, templateScope } = params
	// a scope that names its own primaries (an IED's specification) reads none outside
	if (!placement.gained || placement.places.length > 0) return false
	if (templateScope.primaries.kind === 'whole' || templateScope.owned) return false
	return readsApplicationOutside(tx, {
		sourceQuery: params.sourceQuery,
		applicationRef: params.applicationRef,
		scope: templateScope.primaries,
		scopeCache: params.scopeCache,
		policy: params.policy,
	})
}
