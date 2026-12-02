import type { PlacementListing } from './placement-listing.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { BoundIed } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds.types'
import type {
	MatchKey,
	NamesFollow,
	ScenarioPolicy,
} from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/** What folding the satellites of a placed frame reads: see `foldFrameSatellites`. */
export type FoldFrameSatellitesParams = {
	sourceQuery: Core.Query<Config>
	/** The report of the frame the placement adds. */
	placedFrame: ReportInstance
	scopeRef: Scl.Ref<TopologyStructuralTag>
	/** Where the unit lands. */
	anchor: Scl.Ref<Scl.ElementsOf>
	matchKey: MatchKey
	removalBase: RemovalBase
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
	namesFollow: NamesFollow
	/** The units of the scaffolding the scope leaves out (record ids). */
	leftOut: ReadonlySet<string>
	placementListing: PlacementListing
}

/** What reporting the IEDs a substation template's scope carries reads: see `reportCarriedIeds`. */
export type ReportCarriedIedsParams = {
	sourceQuery: Core.Query<Config>
	/** The IEDs the scope carries, in document order. */
	carriedIeds: readonly BoundIed[]
	matchKey: MatchKey
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
	/** What the consumer asked for with a taken name, absent: the default of the identity placed with. */
	collisions: IedCollisions | undefined
	placementIdentity: ScenarioPolicy['placementIdentity']
}

/** What `assertNoCarriedIeds` takes: the IEDs a fork's scope is bound to. */
export type AssertNoCarriedIedsParams = { carriedIeds: readonly BoundIed[] }

/** What `reportUpdatedIedCopies` takes: whether the report carries the IEDs, and what the update reads of the template. */
export type ReportUpdatedIedCopiesParams = {
	/** The report carries IEDs: with a template's update, the IED copies of each instance are read. */
	carriesIeds?: boolean
	firstPlacement: boolean
	scenario?: LifecycleScenario
	sourceQuery: Core.Query<Config>
	scopeRef: Scl.Ref<TopologyStructuralTag>
	leftOut: ReadonlySet<string>
	/** The instances of the template's frame the update covers. */
	frameInstances: readonly ReportInstance[]
	/** The primaries' instances: what they gain and bind to a logical node a copy gains waits on it. */
	primaryInstances: readonly ReportInstance[]
	policy: ScenarioPolicy
	removalBase: RemovalBase
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
}
