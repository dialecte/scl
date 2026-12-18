import { updateProcessSection } from './process-section'
import { reconcileIedCopies, updateEachInstance } from './ssd-ied-copies'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import {
	acceptedRefIds,
	collisionOverrides,
	followsSource,
	leftOutRefIds,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { resolveRemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import { WHOLE_SSD_SCOPE } from '@/v2019C1/extensions/lifecycle/instance'
import { ssd as instantiateSsd } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { DEFAULT_SSD_FILE_TYPE } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/ssd.constants'
import { inputBindingsOf } from '@/v2019C1/extensions/lifecycle/layers/ied/input-proposals'
import {
	resolveSsdEvidence,
	resolveSsdScope,
	resolveTopologyReconcilables,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { SSD_TEMPLATE_FILE_TYPES } from '@/v2019C1/extensions/lifecycle/report/report-target.constants'
import {
	assertRevisionBaseFits,
	scenarioPolicy,
} from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction'

import type { WrittenApplications } from './asd.types'
import type { AcceptedCarriedIedsParams, ReconcileSsdParams, WrittenSsd } from './ssd.types'
import type { Scl, Config } from '@/v2019C1/config'
import type {
	AppliedFunction,
	AppliedInstance,
} from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { SsdTemplateFileType } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/ssd.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

/**
 * The recipe of `tx.lifecycle.update.ssd` (which then releases what it wrote, see `public-recipes.ts`) - reconcile a project against a (possibly newer) SSD.
 *
 * Mirrors `tx.lifecycle.update.asd` one layer up:
 *  - **first-time** (no instance of any scope primary, or a forced `instantiate`) delegates to
 *    `tx.lifecycle.instantiate.ssd`, so the source is recorded ONCE at document level (`Header > SourceFiles`),
 *    consistent with the direct verb - not scattered per primary.
 *  - **reconcile** first reconciles the IED copy of each instance of a `template` update (`reconcileIedCopies`), each
 *    instance then updated on its own; then cascades to the per-primary update verbs: each Application via `tx.lifecycle.update.asd`
 *    (which cascades to its composed Functions) and each standalone Function via `tx.lifecycle.update.fsd`.
 *
 * `report` + `decisions` gate every write, partitioned per instance by the sub-verbs. The scope is the element
 * the consumer names, a whole template when it names its scaffolding or nothing, one unit when it names that (see
 * `resolveSsdScope`).
 *
 * Returns its applications and functions, each `placed` or `reconciled`, as `update.asd` and `update.fsd` return
 * them: given decisions only those written to, without decisions every one it placed or matched.
 */
export async function ssd(
	tx: Core.Transaction<Config>,
	params: ReconcileSsdParams,
): Promise<WrittenSsd> {
	const { sourceQuery, scopeRef, scenario, report, decisions } = params
	const stagedBefore = tx.getStagedOperations().length

	const scope = await resolveSsdScope(sourceQuery, { ref: scopeRef })
	if (!scope) return { applications: [], functions: [], ieds: [] }
	const { root } = scope

	const { applications: applicationRefs, standaloneFunctions } = await resolveTopologyReconcilables(
		sourceQuery,
		{ scopeRef: root, leftOut: scope.leftOut },
	)

	assertRevisionBaseFits({ verb: 'ssd', scenario, baseQuery: params.baseQuery })
	const policy = scenarioPolicy({ scenario })
	const { matchKey } = policy
	const removalBase =
		params.removalBase ??
		(await resolveRemovalBase({
			policy,
			sourceQuery,
			baseQuery: params.baseQuery,
			target: tx,
			within: scope.root,
		}))
	const templateScope = params.templateScope ?? WHOLE_SSD_SCOPE
	const scopeCache = params.scopeCache ?? new Map<string, boolean>()
	// the entry's evidence stands for a scoped target; otherwise it is read here
	const evidence =
		policy.matchesInstances &&
		(params.evidence ??
			(await resolveSsdEvidence(tx, {
				sourceQuery,
				scopeRef: root,
				applicationRefs,
				standaloneFunctions,
				matchKey,
				leftOut: scope.leftOut,
				scope: templateScope,
				scopeCache,
				scopedMiss: policy.scopedMiss,
			})))
	const firstTime = !evidence || evidence.firstPlacement

	if (firstTime) return placeFirstTime(tx, params)

	// an update of the template reconciles the IED copy of each instance it covers first: what an instance gains then
	// binds to its own copy as it now stands, so each instance is updated on its own
	const copies =
		(scenario ?? 'template') === 'template'
			? await reconcileIedCopies(tx, {
					...params,
					templateScope,
					scopeCache,
					scope,
					policy,
					removalBase,
				})
			: undefined
	const process = {
		...params,
		templateScope,
		scopeCache,
		scope,
		reconcilables: { applications: applicationRefs, standaloneFunctions },
		policy,
		removalBase,
	}
	const written =
		copies && copies.redirectsByFrame.size > 0
			? await updateEachInstance(tx, { process, copies })
			: await updateProcessSection(tx, process)

	// a template update that wrote nothing while its start left the level above out does not hold this revision
	const startedBelowFrame = policy.scopedMiss === 'refuse' && (evidence?.above?.length ?? 0) > 0
	const wroteNothing = tx.getStagedOperations().length === stagedBefore
	// the project now holds this revision of the file: its Header lists it, in every scenario but that one
	if (
		!(startedBelowFrame && wroteNothing) &&
		followsSource({ groups: report ? allGroups(report) : [], decisions })
	) {
		await writeProvenance(tx, {
			sourceQuery,
			target: {
				anchor: 'document',
				fileType: templateFileType(params.fileType) ?? DEFAULT_SSD_FILE_TYPE,
			},
		})
	}

	return { ...written, ieds: copies?.ieds ?? [] }
}

/**
 * A first placement: `instantiate.ssd` places the scope, with the carried IEDs the report lists and the decisions accept
 * (their inputs bound as the consumer chose), and every first-time instance of the report is annotated from it.
 */
async function placeFirstTime(
	tx: Core.Transaction<Config>,
	params: ReconcileSsdParams,
): Promise<WrittenSsd> {
	const { sourceQuery, targetParent, scenario, report, decisions } = params
	const groups = report ? allGroups(report) : []
	const overrides = decisions ? collisionOverrides({ groups, decisions }) : undefined
	// what the consumer left out is not placed; the report made what it holds and what refers to
	// it depend on it, so the decisions leave those out too
	const leftOut = decisions ? leftOutRefIds({ groups, decisions }).sourceIds : undefined
	const { cloneMappings, ieds } = await instantiateSsd(tx, {
		sourceQuery,
		// the consumer's own ref, or none: the same scope, a whole template included, is resolved again
		scopeRef: params.scopeRef,
		targetParent,
		scenario,
		overrides,
		decisionMappings: params.decisionMappings,
		leftOut,
		keepNameTypesFrom: params.keepNameTypesFrom,
		placeholderLineages: params.placeholderLineages,
		collisions: params.collisions,
		fileType: templateFileType(params.fileType),
		// the IEDs the report carries and the consumer accepts, their inputs bound as the consumer chose
		...(report
			? {
					ieds: acceptedCarriedIeds({ groups, decisions: decisions ?? new Map() }),
					inputBindings: inputBindingsOf({
						instances: report.instances,
						inputProposals: params.inputProposals,
					}),
				}
			: {}),
	})
	// first-time SSD clones the scope (frame + fn/app) in one pass; annotate every first-time
	// report instance (frame, applications, standalone functions) from the shared map
	const added = sourceToTargetMap(cloneMappings)
	for (const reportInstance of report?.instances ?? []) {
		if (!reportInstance.rootRef) annotateInstance({ reportInstance, added })
	}
	return {
		...collectInstances(cloneMappings),
		ieds: ieds.map((ref) => ({ ref, placement: 'placed' as const })),
	}
}

/**
 * The carried IEDs the report places that the decisions accept, in the report's order (the template's): the primary of
 * each accepted IED group of an instance it places for the first time.
 */
function acceptedCarriedIeds(params: AcceptedCarriedIedsParams): Scl.Ref<'IED'>[] {
	const { sourceIds } = acceptedRefIds(params)
	return params.groups.flatMap(function carriedIed(group): Scl.Ref<'IED'>[] {
		const { primary } = group
		const id = primary.sourceRef?.id
		return primary.tagName === IED_TAG && id && sourceIds.has(id) ? [{ tagName: IED_TAG, id }] : []
	})
}

/** The type a substation template is recorded as: the report's, one of `SSD_TEMPLATE_FILE_TYPES`; else the default. */
function templateFileType(fileType: SclFileType | undefined): SsdTemplateFileType | undefined {
	return isSsdTemplateFileType(fileType) ? fileType : undefined
}

/** Whether a file type is one a substation template is placed from. */
function isSsdTemplateFileType(fileType: SclFileType | undefined): fileType is SsdTemplateFileType {
	return (SSD_TEMPLATE_FILE_TYPES as readonly (SclFileType | undefined)[]).includes(fileType)
}

/** The instantiated Application / Function roots, read off the clone mappings by tag: each placed. */
function collectInstances(cloneMappings: readonly Scl.CloneMapping[]): WrittenApplications {
	const applications: AppliedInstance<'Application'>[] = []
	const functions: AppliedFunction[] = []

	for (const mapping of cloneMappings) {
		if (mapping.target.tagName === 'Application') {
			applications.push({ ref: mapping.target as Scl.Ref<'Application'>, placement: 'placed' })
		} else if (mapping.target.tagName === 'Function' || mapping.target.tagName === 'SubFunction') {
			functions.push({
				ref: mapping.target as Scl.Ref<'Function'> | Scl.Ref<'SubFunction'>,
				placement: 'placed',
			})
		}
	}

	return { applications, functions }
}
