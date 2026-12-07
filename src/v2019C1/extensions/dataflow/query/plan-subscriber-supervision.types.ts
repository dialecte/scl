import type { SubscribeSupervisionLeft } from '../transaction/subscribe.types'
import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode } from './ied-section.types'
import type { FreeSupervision } from './supervisions.types'
import type { Scl } from '@/v2019C1/config'

/** What a GOOSE or sampled value control block needs so its subscriber supervises it. */
export type SupervisionPlan =
	/** A report control block has none, or the subscriber supervises the control block already. */
	| { kind: 'none' }
	/** The one free supervising logical node the system tool may write: `reference` goes into its `setSrcRef`. */
	| { kind: 'assign'; free: FreeSupervision; reference: string; dataObject: string }
	/** Not assigned: left to `implement`, with the reason. */
	| { kind: 'left'; left: SubscribeSupervisionLeft }

export type PlanSubscriberSupervisionParams = {
	context: DataflowContext
	controlBlock: ControlBlockNode
	subscriber: Scl.Ref<'IED'>
}
