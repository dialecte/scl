import type { KEPT_VALUE_REASONS } from './unlock-lnode.constants'
import type { Config, Scl } from '@/v2019C1/config'
import type { dataflow } from '@/v2019C1/extensions/dataflow'
import type {
	UnsubscribeParams,
	UnsubscribeResult,
} from '@/v2019C1/extensions/dataflow/transaction/unsubscribe.types'
import type * as Core from '@dialecte/core'

export type UnlockLNodeTransaction = Core.Transaction<Config> &
	Core.AllExtensions<Core.MergedExtensions<{ dataflow: typeof dataflow }>>

export type UnlockLNodeParams = {
	lnode: Scl.Ref<'LNode'>
	/** Also end other LNodes' specified signals naming this LNode: their inputs subscribing to its data, and
	 * their controls of it (link cleared, ExtCtrl kept). Default false. */
	unsubscribeOthers?: boolean
	/** Passed to `tx.dataflow.unsubscribe`. Default 'subscriptions'. */
	cleanup?: UnsubscribeParams['cleanup']
}

/** Why an unlock keeps the value of a `DAI` its specification names: see `unlockLNode`. */
export type KeptValueReason = (typeof KEPT_VALUE_REASONS)[number]

/** A `DAI` an unlock leaves with its value, the `DAS` naming it, and why. */
export type KeptValue = {
	dai: Scl.Ref<'DAI'>
	specification: Scl.Ref<'DAS'>
	reason: KeptValueReason
}

/** An element an unlock removed: a `Val`, or a data instance it left with nothing else on it. */
export type RemovedData = Scl.Ref<'Val' | 'DAI' | 'SDI' | 'DOI'>

/** What an unlock did to the data of the logical node implementing the LNode. */
export type UnlockLNodeResult = {
	/** Each element removed: a `Val`, then each `DAI` / `SDI` / `DOI` it left with nothing else on it, walking up. */
	removed: RemovedData[]
	/** Each `DAI` named by a `DAS` of the LNode whose value stays, with why. */
	kept: KeptValue[]
	/** The subscriptions and their bookkeeping ended by the unlock. */
	unsubscribe: UnsubscribeResult
	/** Other LNodes' ControlRefs controlling this LNode whose implementation link the unlock cleared. */
	unlinkedControls: Scl.Ref<'ControlRef'>[]
}

/** What ending the signals of an unlocked LNode did: the subscriptions ended and the controls unlinked. */
export type UnimplementedSignals = Pick<UnlockLNodeResult, 'unsubscribe' | 'unlinkedControls'>
