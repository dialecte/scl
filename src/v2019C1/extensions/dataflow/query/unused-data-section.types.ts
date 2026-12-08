import type { CleanupServiceTag } from './data-cleanup-capability.types'
import type { IedNode } from './ied-section.types'
import type { AnyRawRecord } from '@dialecte/core'

export type UnusedDataSection = {
	dataSets: readonly IedNode<'DataSet'>[]
	fcdas: readonly IedNode<'FCDA'>[]
	services: readonly IedNode<CleanupServiceTag>[]
	/** Every IED of the document, as read with the rest: whose project each one is. */
	ieds: readonly AnyRawRecord[]
	/** The log control blocks of the logical nodes: an IED logging its own data set is one of its clients. */
	logControls: readonly IedNode<'LogControl'>[]
}
