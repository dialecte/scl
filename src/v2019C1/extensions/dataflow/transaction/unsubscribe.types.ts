import type { KEPT_CLEANUP_REASONS } from '../constants/data-cleanup.constants'
import type {
	KeptRegistration,
	RegistrationOperation,
} from '../query/plan-subscription-bookkeeping.types'
import type { ParamRevChange, ParamRevNotRaised } from './param-rev.types'
import type { Scl } from '@/v2019C1/config'
import type { ConfRevControlTag } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.types'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'

export type KeptCleanupReason = (typeof KEPT_CLEANUP_REASONS)[number]

export type KeptCleanup = {
	element: Scl.Ref<'FCDA' | 'DataSet' | ConfRevControlTag>
	why: KeptCleanupReason
}

export type UnsubscribeParams = {
	extRefs: readonly Scl.Ref<'ExtRef'>[]
	/** The ExtRefs implementing the same data object signal go too. Default true. */
	withCompanions?: boolean
	/** Remove data only subscribers use. Default `subscriptions`. */
	cleanup?: 'subscriptions' | 'unused-data'
}

export type UnsubscribeResult = {
	/** Kept (they hold an internal address), their binding cleared. */
	unbound: Scl.Ref<'ExtRef'>[]
	/** Removed (no internal address). */
	removed: Scl.Ref<'ExtRef'>[]
	/** Signals the kept ExtRefs implemented: no longer linked. */
	unlinked: Scl.Ref<'SourceRef'>[]
	registrations: RegistrationOperation[]
	/** The `setSrcRef` values cleared, their LGOS / LSVS kept. */
	supervisions: Scl.Ref<'DAI'>[]
	kept: (KeptRegistration | KeptCleanup)[]
	/** Removed data-set entries. */
	fcdas: Scl.Ref<'FCDA'>[]
	/** Removed data sets. */
	dataSets: Scl.Ref<'DataSet'>[]
	/** Removed control blocks. */
	controlBlocks: Scl.Ref<ConfRevControlTag>[]
	/** The parameter revisions raised for the `setSrcRef` values cleared. */
	paramRevs: ParamRevChange[]
	/** The parameter revisions it could not raise (past `INT32`, or no `INT32`): left as they are. */
	paramRevsNotRaised: ParamRevNotRaised[]
	/** Configuration revisions raised by data-set structure or reference changes. */
	confRevs: {
		controlBlock: Scl.Ref<ConfRevControlTag>
		from: string
		to: string
	}[]
	/** The control blocks whose configuration revision the cleanup could not raise: left as it is. */
	confRevsNotRaised: {
		controlBlock: Scl.Ref<ConfRevControlTag>
		value: string
		refusal: RevisionRefusal
	}[]
}

/** Why an unsubscribe is refused. */
export type UnsubscribeRefusalMeta = { reason: 'eng-right-fix'; ied: Scl.Ref<'IED'> }
