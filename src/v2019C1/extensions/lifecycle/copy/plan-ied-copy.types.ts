import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlacedIedClaim } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision.types'
import type { ReferencePlan } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type * as Core from '@dialecte/core'

export type PlanIedCopyParams = {
	/** The document the IED is read from. */
	sourceQuery: Core.Query<Config>
	ref: Scl.Ref<'IED'>
	/** The other IEDs copied with `ref` as one set: one closure over all of them. */
	alsoRoots?: readonly Scl.Ref<'IED'>[]
	anchor: Scl.Ref<'SCL'>
	/** The consumer's decisions on the groups of references (`outside-references:<family>`); absent: every group dropped. */
	decisions?: DecisionMap
	/** The name the copy claimed, when the caller claimed it already (the apply, refusing a taken name): absent, read here. */
	claim?: PlacedIedClaim
}

/** What copying an IED writes: the name it takes and what its references come to, holder by holder. */
export type IedCopyPlan = ReferencePlan & {
	/** The name the copy is written under. */
	name: string
	/** The claim the name comes from: the name asked for, whether it is taken, the name numbering writes. */
	claim: PlacedIedClaim
}
