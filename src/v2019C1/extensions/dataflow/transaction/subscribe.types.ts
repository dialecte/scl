import type { SUBSCRIBE_REFUSAL_REASONS } from '../constants/subscribe.constants'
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

export type SubscribeResult = {
	/** The ExtRefs now naming the control block. */
	bound: Scl.Ref<'ExtRef'>[]
	registrations: SubscribeRegistration[]
	mustDecide: SubscribeMustDecide[]
}

/** Why a subscribe is refused. */
export type SubscribeRefusalMeta = {
	reason: SubscribeRefusalReason
	extRef: Scl.Ref<'ExtRef'>
}
