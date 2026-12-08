import type { SUBSCRIBE_REFUSAL_REASONS } from '../constants/subscribe.constants'
import type { ParamRevChange, ParamRevNotRaised } from './param-rev.types'
import type { Scl } from '@/v2019C1/config'
import type { ConfRevControlTag } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.types'

export type SubscribeRefusalReason = (typeof SUBSCRIBE_REFUSAL_REASONS)[number]

export type SubscribeParams = {
	/** The input to bind. */
	extRef: Scl.Ref<'ExtRef'>
	/** The control block of the publisher to bind it to; it must exist already. */
	controlBlock: Scl.Ref<ConfRevControlTag>
	/** The ExtRefs of the same logical node implementing the same data object go with it. Default true. */
	withCompanions?: boolean
}

/** A registration of the subscriber a subscribe wrote. */
export type SubscribeRegistration = {
	element: Scl.Ref<'IEDName' | 'ClientLN'>
	/** `created`: a new one; `widened`: an `IEDName` naming a logical device or node cleared to name the IED. */
	effect: 'created' | 'widened'
}

/** What the rules do not settle and a person must: nothing was written. */
export type SubscribeMustDecide = {
	/** The access point of the subscriber the registration names. */
	what: 'ap-ref'
	subscriber: Scl.Ref<'IED'>
	/** The access points of the subscriber that may be named. */
	candidates: string[]
}

/** Why a supervising logical node of the subscriber is not assigned: none to assign, several to choose from, or none the system tool may write. */
export type SubscribeSupervisionWhy = 'none-free' | 'several-free' | 'not-settable'

/** A supervision a subscribe leaves to `implement`: nothing was written. */
export type SubscribeSupervisionLeft = {
	subscriber: Scl.Ref<'IED'>
	controlBlock: Scl.Ref<'GSEControl' | 'SampledValueControl'>
	/** The class of the supervising logical node. */
	category: 'LGOS' | 'LSVS'
	why: SubscribeSupervisionWhy
	/** The supervising logical nodes to choose from (`several-free`) or that the tool may not write (`not-settable`). */
	candidates: Scl.Ref<'LN'>[]
}

/** What a subscribe did of the supervision of a GOOSE or sampled value control block: empty for a report. */
export type SubscribeSupervisions = {
	/** The `setSrcRef` data attributes now holding the reference to the control block. */
	assigned: Scl.Ref<'DAI'>[]
	leftToImplement: SubscribeSupervisionLeft[]
	/** The parameter revisions raised for the value written. */
	paramRevs: ParamRevChange[]
	/** The parameter revisions it could not raise (past `INT32`, or no `INT32`): left as they are. */
	paramRevsNotRaised: ParamRevNotRaised[]
}

export type SubscribeResult = {
	/** The ExtRefs now naming the control block. */
	bound: Scl.Ref<'ExtRef'>[]
	registrations: SubscribeRegistration[]
	mustDecide: SubscribeMustDecide[]
	supervisions: SubscribeSupervisions
}

/** Why a subscribe is refused. */
export type SubscribeRefusalMeta = {
	reason: SubscribeRefusalReason
	extRef: Scl.Ref<'ExtRef'>
}
