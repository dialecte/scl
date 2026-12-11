import type { AppliedInstance } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { LifecycleApplyParams } from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	DecisionMap,
	DiffReport,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'

export type ApplyIedParams = {
	/** What the report was made for: an IED of a source file and the project's root. */
	target: Extract<LifecycleApplyParams, { verb: 'ied' }>
	report: DiffReport
	decisions: DecisionMap
	placeholderLineages: PlaceholderLineages
	/** What tells an element the template dropped from one the project added, read once for the whole apply. */
	removalBase: RemovalBase
}

/** What an IED's apply wrote: the IEDs it placed or updated and, for a copy, the warnings of the copy as decided. */
export type AppliedIed = {
	ieds: AppliedInstance<'IED'>[]
	/** A copy only: the warnings of what it wrote (the decided description's); none when the IED's group is skipped. */
	warnings?: ReportWarning[]
}
