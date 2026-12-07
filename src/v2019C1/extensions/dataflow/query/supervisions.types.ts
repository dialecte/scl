import type { Supervision } from '../dataflow.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { Scl } from '@/v2019C1/config'
import type { AnyTrackedRecord } from '@dialecte/core'

/** How one kind of control block is supervised: the class of the supervising logical node and its data object. */
export type SupervisionKind = { lnClass: string; dataObject: string }

/**
 * The supervisions of a document, read once per call: the supervision of a control block in a
 * subscriber IED, each pair answered once in the call (many ExtRefs share one pair).
 */
export type SupervisionIndex = {
	supervisionOf: (params: SupervisionLookup) => Supervision | undefined
	/** The supervising logical nodes of a class in an IED whose `setSrcRef` holds no value, in document order. */
	freeOf: (params: { subscriber: Scl.Ref<'IED'>; lnClass: string }) => readonly FreeSupervision[]
}

/**
 * A supervising logical node whose `setSrcRef` holds no value: where a reference to a control block can be written.
 * The data object and its `setSrcRef` are those the logical node holds; a missing one is left for the type to tell.
 */
export type FreeSupervision = {
	node: IedNode<'LN' | 'LN0'>
	/** The supervising data object it holds, when it holds one. */
	doi?: Scl.Ref<'DOI'>
	/** The `setSrcRef` data attribute instance as read, when it holds one: its `valKind` and `valImport` tell whether it may be written. */
	dai?: AnyTrackedRecord
	/** The empty `Val` it holds, when it has one. */
	emptyVal?: Scl.Ref<'Val'>
}

/** A control block and the subscriber IED whose supervision of it is looked up. */
export type SupervisionLookup = { controlBlock: ControlBlockNode; subscriber: Scl.Ref<'IED'> }

/** The first supervision (in document order) of a value naming a control block, with its position. */
export type IndexedSupervision = { supervision: Supervision; position: number }
