import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { Scl } from '@/v2019C1/config'
import type { TupleTargetParts } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.types'

/** What a control block needs so its registrations name one subscriber. */
export type RegistrationPlan =
	| { kind: 'none' }
	/** An `IEDName` naming a logical device or node of the subscriber: cleared to name the IED, its `apRef` kept. */
	| { kind: 'widen'; registration: IedNode<'IEDName'> }
	/** A new `IEDName`; `apRef` is the access point an existing registration of the subscriber names, else to choose. */
	| { kind: 'add-iedname'; apRef: string | undefined }
	/** A new `ClientLN` of the logical node `parts` name (and `lnUuid`, when it has one), in `container` (an `RptEnabled` to create when absent). */
	| {
			kind: 'add-client'
			apRef: string | undefined
			container: Scl.Ref<'RptEnabled'> | undefined
			parts: TupleTargetParts
			lnUuid: string | undefined
	  }
	/** The logical node of the ExtRef has no address a `ClientLN` can name. */
	| { kind: 'unaddressable' }
	/** The report control block serves its clients already. */
	| { kind: 'full' }

export type PlanSubscriberRegistrationParams = {
	context: DataflowContext
	controlBlock: ControlBlockNode
	/** An ExtRef to bind: its IED and logical node are the subscriber. */
	extRef: IedNode<'ExtRef'>
}
