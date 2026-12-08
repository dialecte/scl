import type { KeptCleanup } from '../transaction/unsubscribe.types'
import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { SubscriptionBookkeeping } from './plan-subscription-bookkeeping.types'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'

export type PlanUnusedDataCleanupParams = {
	context: DataflowContext
	ending: readonly IedNode<'ExtRef'>[]
	bookkeeping: SubscriptionBookkeeping
}

export type ConfRevChange = {
	controlBlock: ControlBlockNode
	from: string
	to: string
}

/** A control block whose `confRev` the cleanup cannot raise: no unsigned 32-bit number, or 10000 past its limit. */
export type CleanupConfRevNotRaised = {
	controlBlock: ControlBlockNode
	value: string
	refusal: RevisionRefusal
}

export type UnusedDataCleanupPlan = {
	fcdas: IedNode<'FCDA'>[]
	dataSets: IedNode<'DataSet'>[]
	controlBlocks: ControlBlockNode[]
	confRevs: ConfRevChange[]
	/** The control blocks whose counter the cleanup leaves as it is. */
	confRevsNotRaised: CleanupConfRevNotRaised[]
	kept: KeptCleanup[]
}

/** The entries the cleanup removes and keeps once no data set of a received dataflow IED is emptied, and those data sets. */
export type WholeDataSetsPlan = Pick<UnusedDataCleanupPlan, 'fcdas' | 'kept'> & {
	/** The data sets of received dataflow IEDs every entry of which would have gone: kept whole. */
	neverEmptied: ReadonlySet<string>
}
