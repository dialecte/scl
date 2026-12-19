import { findFrameInstances, keepFramesInScope } from './find-frame-instances'
import {
	resolveInstanceLevels,
	leaveOutOfFrame,
	pinLeftOut,
	resolveTemplateFrame,
	toPinnedMatches,
} from './resolve-instance-levels'

import { toRef } from '@dialecte/core/helpers'

import { FRAME_OMIT_CHILD_TAGS } from '@/v2019C1/constants'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import {
	acceptedRefIds,
	collisionOverrides,
	groupsForInstance,
	reportInstanceById,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { nameMatchingOf } from '@/v2019C1/extensions/lifecycle/engine/name-match-of'
import { reconcile } from '@/v2019C1/extensions/lifecycle/engine/reconcile'

import type {
	FrameBeforeRemovalsParams,
	LevelsStandingParams,
	FrameReconciliation,
} from './reconcile-topology-frame.types'
import type { InstanceLevels } from './resolve-instance-levels.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { InstanceAdditions } from '@/v2019C1/extensions/lifecycle/engine/repoint-added-references.types'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/**
 * Reconcile a topology scope's OWN structural content (Substation/VoltageLevel/Bay attributes +
 * BayType + equipment) against a newer source, matched by identity.
 *
 * Finds the levels the scope instances sit on ({@link findFrameInstances}): by `templateUuid`
 * (stamp) / `uuid` (keep) for a level created from the scope root - rename-robust, since the frame
 * carries stamped lineage - or, for a level of the project the scope root was mapped onto, as the
 * one holding what the placement put there (it then only receives contributions). Then runs the shared engine `reconcile` over each matched
 * instance's structural subtree with the fn/app tags as a BOUNDARY, so the delegated
 * Applications/Functions are left to the fn/app cascade. Several bays may share one `templateUuid`
 * (a bay-typical instantiated more than once): EACH is reconciled, gated by ONLY its own report
 * groups (partitioned by instance) so the user can update a subset. No-op when no instance exists
 * (a first-time update instantiates instead).
 */
export async function reconcileTopologyFrame(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		scopeRef: Scl.Ref<TopologyStructuralTag>
		/** What the update is for: an update from a newer template pairs what it adds with what the project holds by name. */
		scenario?: LifecycleScenario
		/** Default true; false for the specification beside an IED, whose elements the IED walk pairs: no name matching. */
		matchesByName?: boolean
		matchKey: MatchKey
		identityMode: ScenarioPolicy['identityMode']
		/** A level the template gained whose name a sibling holds is numbered. */
		bumpsCollisions: boolean
		/** What tells an element the source dropped from one the project added: see `classifyUnmatched`. */
		removalBase: RemovalBase
		/** Whose names an update follows: see `visibleAttributes`. */
		namesFollow: NamesFollow
		/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
		placeholderLineages?: PlaceholderLineages
		report?: DiffReport
		decisions?: DecisionMap
		/** Reconcile only the frame instances in the scope: one above it is out (C1). Absent: every one. */
		frameScope?: TemplateScope
		/** The run's membership memo, made with the scope. */
		scopeCache?: ScopeCache
		/** The consumer's choices, among them where a level the template gained lands per instance. */
		decisionMappings?: DecisionMappings
		/** The template's elements the scope leaves out (record ids): never matched to what the project holds, nor written. */
		leftOut?: ReadonlySet<string>
		/**
		 * Run in each instance once the frame's additions are written and before its removals, given the instance and
		 * where each level of the unit now stands (a level the template gained, the one just created).
		 */
		beforeRemovals?: (params: FrameBeforeRemovalsParams) => Promise<void>
	},
): Promise<FrameReconciliation> {
	const { sourceQuery, scopeRef, matchKey, identityMode, bumpsCollisions, report } = params
	const { decisions } = params

	const frameInstances = await findFrameInstances(tx, {
		sourceQuery,
		scopeRef,
		matchKey,
		leftOut: params.leftOut,
	})
	const instances = (
		await keepFramesInScope(tx, {
			frames: frameInstances,
			scope: params.frameScope ?? { kind: 'whole' },
			scopeCache: params.scopeCache ?? new Map(),
		})
	).map((frameInstance) => frameInstance.instance)

	// what was added to each frame instance: its references are repointed by the caller once the
	// fn/app cascade has placed everything they can point at
	const additions: InstanceAdditions[] = []
	const instanceLevelsList: InstanceLevels[] = []
	// the template's levels, read once for every instance
	const wholeFrame = await resolveTemplateFrame(sourceQuery, scopeRef)
	const templateFrame = leaveOutOfFrame({ templateFrame: wholeFrame, leftOut: params.leftOut })

	for (const instance of instances) {
		const instanceGroups = groupsForInstance(report, instance.id)
		const accepted = decisions ? acceptedRefIds({ groups: instanceGroups, decisions }) : undefined
		const overrides = decisions
			? collisionOverrides({ groups: instanceGroups, decisions })
			: undefined

		// a level of the project the unit was mapped onto only receives what the template gives it
		const projectOwned = frameInstances.some(
			(frameInstance) => frameInstance.instance.id === instance.id && frameInstance.projectOwned,
		)
		// each level below the unit stands on the level this instance holds for it, or is new to it
		const { levels: instanceLevels, gained } = await resolveInstanceLevels(tx, {
			sourceQuery,
			templateFrame,
			frameInstance: toRef(instance) as Scl.Ref<Scl.ElementsOf>,
			matchKey,
			decisionMappings: params.decisionMappings,
		})
		// a level the template gained is created under the name the consumer asked for in the Map
		// step — a value edited in the review has the last word
		const levelOverrides = new Map(overrides ?? [])
		for (const { sourceRef, decision } of gained) {
			const name = decision && 'create' in decision ? decision.create.name : undefined
			const edited = levelOverrides.get(sourceRef.id)
			if (name && !edited?.name) levelOverrides.set(sourceRef.id, { ...edited, name })
		}
		const { cloneMappings: reconcileMappings } = await reconcile(tx, {
			sourceQuery,
			sourceRootRef: scopeRef,
			instanceRootRef: instance,
			matchKey,
			identityMode,
			bumpsCollisions,
			removalBase: params.removalBase,
			namesFollow: params.namesFollow,
			placeholderLineages: params.placeholderLineages,
			accepted,
			overrides: levelOverrides,
			omit: FRAME_OMIT_CHILD_TAGS,
			instanceRootIsProjectOwned: projectOwned,
			pinnedMatches: pinLeftOut({
				pinnedMatches: toPinnedMatches({ instanceLevels, scopeRef }),
				leftOut: params.leftOut,
			}),
			notSelected: params.leftOut,
			nameMatching: nameMatchingOf({
				scenario: params.scenario,
				enabled: params.matchesByName,
				instance,
				decisionMappings: params.decisionMappings,
			}),
			...(params.beforeRemovals
				? {
						beforeRemovals: async function beforeFrameRemovals({ added }) {
							await params.beforeRemovals?.({
								instanceRootRef: instance,
								instanceLevels: levelsStanding({
									instanceLevels,
									created: sourceToTargetMap([...added]),
								}),
								added,
							})
						},
					}
				: {}),
		})
		// carry the report->applied correlation onto this frame instance's report nodes (fn/app tags
		// are a boundary here — their instances are annotated by the fn/app cascade)
		const created = sourceToTargetMap(reconcileMappings)
		const reportInstance = reportInstanceById(report, instance.id)
		additions.push({ instanceRootRef: instance, cloneMappings: reconcileMappings })
		if (reportInstance) annotateInstance({ reportInstance, added: created })

		// where each level now stands: a level new to the instance stands on the one just created
		instanceLevelsList.push(levelsStanding({ instanceLevels, created }))
	}

	return { additions, instanceLevelsList }
}

/** Where each level of the unit stands in an instance: as held, or, for a level the template gained, the one created. */
function levelsStanding(params: LevelsStandingParams): InstanceLevels {
	const { instanceLevels, created } = params
	const standing = new Map<string, Scl.Ref<Scl.ElementsOf> | undefined>()
	for (const [sourceId, level] of instanceLevels) {
		const createdLevel = created.get(sourceId)
		standing.set(
			sourceId,
			level ?? (createdLevel ? (toRef(createdLevel) as Scl.Ref<Scl.ElementsOf>) : undefined),
		)
	}
	return standing
}
