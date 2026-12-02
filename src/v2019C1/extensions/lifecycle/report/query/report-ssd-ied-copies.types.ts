import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type {
	ReportedElement,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type {
	IedChangesNotAppliedReason,
	SsdIedCopy,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ssd-ied-instances.types'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/** What `reportIedCopies` takes: the template's scope and the instances of its frame the update covers. */
export type ReportIedCopiesParams = {
	sourceQuery: Core.Query<Config>
	scopeRef: Scl.Ref<TopologyStructuralTag>
	/** The template's elements the update leaves out (record ids). */
	leftOut: ReadonlySet<string>
	/** The instances of the template's frame the update covers. */
	frames: readonly Scl.Ref<Scl.ElementsOf>[]
	policy: ScenarioPolicy
	removalBase: RemovalBase
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
}

/** The IED copies of an update: the instances it reconciles, grouped by the frame instance they belong to, and what it told of. */
export type IedCopiesReport = {
	instances: ReportInstance[]
	/** The instances of each frame instance (its record id). */
	byFrame: ReadonlyMap<string, readonly ReportInstance[]>
	warnings: ReportWarning[]
}

/** What `linkIedCopies` takes: the IED copies' report and the topology's instances of the update. */
export type LinkIedCopiesParams = {
	sourceQuery: Core.Query<Config>
	copies: IedCopiesReport
	frameInstances: readonly ReportInstance[]
	primaryInstances: readonly ReportInstance[]
}

/** What `changesNotApplied` takes: the copy left as it is, why, and what the update would have changed in it. */
export type ChangesNotAppliedParams = {
	copy: SsdIedCopy
	reason: IedChangesNotAppliedReason
	changes: ReportedElement[]
}

/** What `belongsToFrame` takes: a primary's instance, the frame instance, and the record ids the frame holds. */
export type BelongsToFrameParams = {
	instance: ReportInstance
	frameId: string
	held: ReadonlySet<string>
}
