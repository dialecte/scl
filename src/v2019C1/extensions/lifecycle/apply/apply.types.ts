import type { Scl } from '@/v2019C1/config'
import type {
	LifecycleApplyParams,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { BayCopyScope } from '@/v2019C1/extensions/lifecycle/copy/plan-bay-copy.types'
import type {
	DecisionMap,
	DiffReport,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'

/** How an apply wrote an instance: `placed` for the first time, or `reconciled` (matched, then updated). */
export type AppliedPlacement = 'placed' | 'reconciled'

/** An instance root a lifecycle write produced or reconciled, with how it was written. */
export type AppliedInstance<GenericTag extends Scl.ElementsOf> = {
	ref: Scl.Ref<GenericTag>
	placement: AppliedPlacement
}

/** A function or a subfunction a lifecycle write produced or reconciled. */
export type AppliedFunction = AppliedInstance<'Function' | 'SubFunction'>

/**
 * The instance roots a lifecycle write produced or reconciled, discriminated by
 * verb, each saying how it was written. Flat arrays are scenario-honest:
 * `instantiate` yields exactly one root set, every root `placed`; `update` may
 * reconcile several instances of one template (each listed `reconciled`, a
 * function an instance gains `placed`). A root the write left as it is (no
 * change of it accepted, its file reference not brought to the newer revision)
 * is not listed. The "not decided yet" apply track yields empty arrays.
 */
export type AppliedInstances =
	| { verb: 'fsd'; functions: AppliedInstance<'Function' | 'SubFunction'>[] }
	| {
			verb: 'asd'
			applications: AppliedInstance<'Application'>[]
			functions: AppliedInstance<'Function' | 'SubFunction'>[]
	  }
	| {
			verb: 'ssd'
			applications: AppliedInstance<'Application'>[]
			functions: AppliedInstance<'Function' | 'SubFunction'>[]
			/** The IEDs the template carries, placed with a first placement. */
			ieds: AppliedInstance<'IED'>[]
	  }
	| { verb: 'ied'; ieds: AppliedInstance<'IED'>[] }

/**
 * The result of `tx.lifecycle.apply`: the effective `report` plus the instance
 * roots the write produced/reconciled (`instances`). Consumers act on the roots
 * in the SAME transaction (name, wire, select, chain) without re-deriving them.
 * For an IED copy, `report` is a new object whose copy warnings are those of the copy as
 * decided (what this run wrote), its other warnings kept; none when the IED's group is
 * skipped; the report given left as it was. Every other verb returns the report given.
 */
export type ApplyResult = {
	report: DiffReport
	instances: AppliedInstances
}

/** An apply's target with the operation its report target decided (see `reportTargetOf`): never the default. */
export type ResolvedApplyParams = LifecycleApplyParams & { scenario: LifecycleScenario }

/** What the verb an apply delegates to is given: the target, the report and decisions, what was read once for it. */
export type RunVerbParams = {
	/** What the copy of a Bay is made of, read once by the fit check (a Bay copy only). */
	bayCopyScope?: BayCopyScope
	target: ResolvedApplyParams
	report: DiffReport
	decisions: DecisionMap
	removalBase: RemovalBase
	placeholderLineages: PlaceholderLineages
}

/** The ssd arm of the apply: a target naming a substation template. */
export type ApplySsdParams = RunVerbParams & {
	target: Extract<LifecycleApplyParams, { verb: 'ssd' }>
}

/** What the verb an apply delegates to wrote: its instance roots and, for an IED copy, the warnings of the copy as decided. */
export type VerbOutcome = {
	instances: AppliedInstances
	warnings?: readonly ReportWarning[]
}
