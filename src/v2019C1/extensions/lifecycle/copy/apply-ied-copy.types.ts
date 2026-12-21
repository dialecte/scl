import type { CopySource } from './copy.types'
import type { CopyRegistrations } from './describe-ied-copy.types'
import type { IedCopyDescription } from './describe-ied-copy.types'
import type { RenewedElement } from './renew-identifiers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ApplyIedParams } from '@/v2019C1/extensions/lifecycle/apply/apply-ied.types'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { PlacedCarriedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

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

export type CloneIedCopiesParams = {
	/** The document the IEDs are read from. */
	sourceQuery: Core.Query<Config>
	/** The project root the copies are written under. */
	anchor: Scl.Ref<'SCL'>
	copySource: CopySource
	/** The IEDs copied, in the order of their descriptions. */
	refs: readonly Scl.Ref<'IED'>[]
	/** What copying each writes, read once (`describeIedCopies`). */
	descriptions: readonly IedCopyDescription[]
	/** Which side keeps the name of a data type both documents hold, for a copy read from another document. */
	keepNameTypesFrom?: 'source' | 'target'
	placeholderLineages?: PlaceholderLineages
}

/** The copies written: each IED as placed, every clone of the set, and the redirects of the connections. */
export type ClonedIedCopies = {
	copies: readonly PlacedCarriedIed[]
	/** What the IEDs and their connections cloned, in the order of the copies. */
	cloneMappings: readonly Scl.CloneMapping[]
	redirectMappings: readonly RedirectMapping[]
}

export type SettleIedCopiesParams = {
	sourceQuery: Core.Query<Config>
	copies: readonly PlacedCarriedIed[]
	/** The descriptions the copies were written from, in the same order. */
	descriptions: readonly IedCopyDescription[]
	decisions: DecisionMap
	/** Everything the pass cloned, the IEDs' and what carries their names (a Bay's LNodes): the names follow in all of it. */
	cloneMappings: readonly Scl.CloneMapping[]
}
