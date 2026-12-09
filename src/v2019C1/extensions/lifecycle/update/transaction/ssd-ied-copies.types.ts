import type { WrittenApplications } from './asd.types'
import type { UpdateProcessSectionParams } from './process-section.types'
import type { ReconcileSsdParams } from './ssd.types'
import type { Scl } from '@/v2019C1/config'
import type { AppliedInstance } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { SsdScope } from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'

/** What `reconcileIedCopies` takes: the update's parameters and what its recipe read once. */
export type ReconcileIedCopiesParams = ReconcileSsdParams & {
	scope: SsdScope
	policy: ScenarioPolicy
	removalBase: RemovalBase
}

/** The IED copies an update reconciled, and where each instance of the frame finds the logical nodes of its own copy. */
export type ReconciledIedCopies = {
	ieds: AppliedInstance<'IED'>[]
	/** The instances of the template's frame the update covers. */
	frames: Scl.Ref<Scl.ElementsOf>[]
	/** What the template's elements stand for in the copies of each instance (record id of the frame instance). */
	redirectsByFrame: ReadonlyMap<string, readonly RedirectMapping[]>
}

/** What `updateEachInstance` takes: the process section's parameters and the copies reconciled. */
export type UpdateEachInstanceParams = {
	process: UpdateProcessSectionParams
	copies: ReconciledIedCopies
}

/** What each instance's update wrote, together. */
export type WrittenInstances = WrittenApplications
