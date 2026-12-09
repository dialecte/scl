import type { CopyRegistrations } from './describe-ied-copy.types'
import type { RenewedElement } from './renew-identifiers.types'
import type { Scl } from '@/v2019C1/config'
import type { ApplyIedParams } from '@/v2019C1/extensions/lifecycle/apply/apply-ied.types'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlacedCarriedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names.types'

export type ApplyIedCopyParams = ApplyIedParams

export type FollowCopiedObjectReferencesParams = {
	/** The values the copy renewed: the logical device names among them. */
	renewals: readonly RenewedElement[]
	/** The copy, with what was cloned of it. */
	placed: PlacedCarriedIed
}

export type WriteCopyRegistrationsParams = {
	copy: PlacedCarriedIed
	registrations: CopyRegistrations
	decisions: DecisionMap
	/** Everything the copy cloned: each source logical node and its copy. */
	cloneMappings: readonly Scl.CloneMapping[]
}
