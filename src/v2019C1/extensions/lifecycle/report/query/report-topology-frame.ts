import { buildReportInstance } from './report-instance'

import { toRef } from '@dialecte/core/helpers'

import { FRAME_OMIT_CHILD_TAGS } from '@/v2019C1/constants'
import {
	findReferencesOutsideScope,
	idOfOutside,
	resolveContributionScope,
	withReferencesNotPlaced,
} from '@/v2019C1/extensions/lifecycle/engine/contribution-scope'
import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { nameMatchingOf } from '@/v2019C1/extensions/lifecycle/engine/name-match-of'
import {
	describeGainedLevels,
	describeHeldPlacement,
	findFrameInstances,
	keepFramesInScope,
	resolveInstanceLevels,
	leaveOutOfFrame,
	pinLeftOut,
	resolveTemplateFrame,
	toPinnedMatches,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { describeKeyPassMatches } from '@/v2019C1/extensions/lifecycle/mapping/describe-match-mapping'

import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PinnedMatches } from '@/v2019C1/extensions/lifecycle/engine/match-child.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { InstanceLevels } from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { DecisionMappings, ReportMapping } from '@/v2019C1/extensions/lifecycle/mapping'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/**
 * Report (read-only) what `update.ssd` would change in the topology scope's OWN structural content
 * (Substation/VoltageLevel/Bay attributes + BayType + equipment), matched by the stamped
 * `templateUuid` lineage — on each level an instance sits on ({@link findFrameInstances}): one
 * created from the scope root, or one of the project the scope root was mapped onto, which only
 * receives what the template contributes below it. The fn/app tags are a BOUNDARY: their changes are covered by the per-primary
 * Application/Function reports, so this diff excludes them.
 *
 * Several bays may share one `templateUuid` (a bay-typical instantiated more than once), so EVERY
 * matching instance is diffed and returned as its own {@link ReportInstance}; each owns its groups so
 * the decision layer can target a subset. On a first placement the frame is reported as one added
 * instance, or against the element of the project its root is mapped onto.
 *
 * On an update, where each level of the unit stands is read once per instance and serves the diff,
 * the levels listed as held, the levels the template gained (each the consumer's choice), and is
 * returned for the primaries the template gained (`instanceLevelsList`).
 */
export async function reportTopologyFrame(
	query: Core.Query<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		scopeRef: Scl.Ref<TopologyStructuralTag>
		/** What the report is for: an update from a newer template pairs what it adds with what the project holds by name. */
		scenario?: LifecycleScenario
		/** Default true; false for the specification beside an IED, whose elements the IED walk pairs: no name matching. */
		matchesByName?: boolean
		/** The scenario's key an instance element carries its source element's uuid in. */
		matchKey: MatchKey
		/** The project holds no instance of the scope yet, or a new one was asked for. */
		firstPlacement: boolean
		/** Only the frame instances in the scope are reported: one above it is out (C1). Absent: every one. */
		frameScope?: TemplateScope
		/** The run's membership memo, made with the scope. */
		scopeCache?: ScopeCache
		/** The element of the project the scope root is mapped onto, on a first placement. */
		mappedOnto?: Scl.Ref<Scl.ElementsOf>
		/** Where each level below the scope root lands, on a first placement. */
		pinnedMatches?: PinnedMatches
		/** The consumer's choices, among them where a level the template gained lands per instance. */
		decisionMappings?: DecisionMappings
		/** What tells an element the source dropped from one the project added: see `classifyUnmatched`. */
		removalBase: RemovalBase
		/** What the consumer's resolution tells the diff, read once: see `DiffPolicy`. */
		diffPolicy: DiffPolicy
		/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
		placeholderLineages?: PlaceholderLineages
		/** Whose names an update follows: see `visibleAttributes`. */
		namesFollow: NamesFollow
		/** The template's elements the scope leaves out (record ids): never matched to what the project holds, nor listed. */
		leftOut?: ReadonlySet<string>
	},
): Promise<{
	instances: ReportInstance[]
	instanceLevelsList: InstanceLevels[]
	/** The match choices the instances offer: the report's own, no instance lists them. */
	matchChoices: ReportMapping[]
}> {
	const { sourceQuery, scopeRef, matchKey, mappedOnto, pinnedMatches } = params

	// On instantiate the frame scope root is entirely ADDED: diff the source root against NO instance
	// (instanceRootRef undefined) so the added frame (Substation/VoltageLevel/Bay attrs + equipment,
	// fn/app omitted) surfaces as its own report instance with `rootRef` undefined. `apply` then fills
	// each node's `appliedRef` (the placed TEMPLATE_1 element), so the consumer places the added frame
	// on the NEW bay — not conflated with the existing same-named one.
	// A root MAPPED onto an element of the project is that element: what it holds is left as it is,
	// only what it lacks is added — and each level below it lands where its own mapping says.
	if (params.firstPlacement) {
		// what the frame pours into a level references what the unit places only, as the apply pours it
		const scope = await resolveContributionScope(sourceQuery, {
			roots: [scopeRef],
			leftOut: params.leftOut,
		})
		// a reference naming what the unit does not place would name nothing in the project: not written, told of
		const notPlaced = await findReferencesOutsideScope(sourceQuery, {
			root: scopeRef,
			scope,
			omit: FRAME_OMIT_CHILD_TAGS,
			leftOut: params.leftOut,
		})
		const notSelected = new Set([...(params.leftOut ?? []), ...notPlaced.map(idOfOutside)])
		const instanceDiff = await diff({
			sourceQuery,
			targetQuery: query,
			sourceRootRef: scopeRef,
			instanceRootRef: mappedOnto,
			matchKey,
			removalBase: params.removalBase,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
			namesFollow: params.namesFollow,
			omit: FRAME_OMIT_CHILD_TAGS,
			notSelected,
			...(mappedOnto
				? {
						instanceRootIsProjectOwned: true,
						contributeOnly: true,
						refsAlwaysAdded: true,
						keepLeftoverRefs: true,
						pinnedMatches,
					}
				: {}),
		})
		const reportInstance = await buildReportInstance(query, {
			instanceDiff,
			instance: undefined,
			sourceQuery,
			sourceRef: scopeRef,
		})
		const placed = withReferencesNotPlaced({ told: reportInstance, referencesNotPlaced: notPlaced })
		return { instances: [placed], instanceLevelsList: [], matchChoices: [] }
	}

	const frameInstances = await findFrameInstances(query, {
		sourceQuery,
		scopeRef,
		matchKey,
		leftOut: params.leftOut,
	})
	const instances = (
		await keepFramesInScope(query, {
			frames: frameInstances,
			scope: params.frameScope ?? { kind: 'whole' },
			scopeCache: params.scopeCache ?? new Map(),
		})
	).map((frameInstance) => frameInstance.instance)

	const reportInstances: ReportInstance[] = []
	const instanceLevelsList: InstanceLevels[] = []
	const matchChoices: ReportMapping[] = []
	// the template's levels, read once for every instance
	const wholeFrame = await resolveTemplateFrame(sourceQuery, scopeRef)
	const templateFrame = leaveOutOfFrame({ templateFrame: wholeFrame, leftOut: params.leftOut })
	for (const instance of instances) {
		// a level of the project the unit was mapped onto only receives what the template gives it
		const projectOwned = frameInstances.some(
			(frameInstance) => frameInstance.instance.id === instance.id && frameInstance.projectOwned,
		)
		// each level below the unit stands on the level this instance holds for it, or is new to it
		const frameInstance = toRef(instance) as Scl.Ref<Scl.ElementsOf>
		const placement = await resolveInstanceLevels(query, {
			sourceQuery,
			templateFrame,
			frameInstance,
			matchKey,
			decisionMappings: params.decisionMappings,
		})
		instanceLevelsList.push(placement.levels)
		const instanceDiff = await diff({
			sourceQuery,
			targetQuery: query,
			sourceRootRef: scopeRef,
			instanceRootRef: instance,
			matchKey,
			removalBase: params.removalBase,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
			namesFollow: params.namesFollow,
			omit: FRAME_OMIT_CHILD_TAGS,
			pinnedMatches: pinLeftOut({
				pinnedMatches: toPinnedMatches({ instanceLevels: placement.levels, scopeRef }),
				leftOut: params.leftOut,
			}),
			notSelected: params.leftOut,
			...(projectOwned ? { instanceRootIsProjectOwned: true } : {}),
			nameMatching: nameMatchingOf({
				scenario: params.scenario,
				enabled: params.matchesByName,
				instance,
				decisionMappings: params.decisionMappings,
			}),
		})
		const matches = await describeKeyPassMatches(query, {
			keyPairings: instanceDiff.keyPairings,
			placedFor: instance,
		})
		matchChoices.push(...matches)
		const reportInstance = await buildReportInstance(query, {
			instanceDiff,
			instance,
			sourceQuery,
			sourceRef: scopeRef,
		})
		// the levels it already sits on (held), then the ones the template gained (the consumer's call)
		const held = await describeHeldPlacement(query, { placement })
		const gained = await describeGainedLevels(query, { sourceQuery, frameInstance, placement })
		reportInstance.mappings = [...held, ...gained, ...reportInstance.mappings]
		reportInstances.push(reportInstance)
	}
	return { instances: reportInstances, instanceLevelsList, matchChoices }
}
