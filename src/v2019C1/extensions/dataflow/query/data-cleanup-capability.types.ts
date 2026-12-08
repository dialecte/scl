import type { CLEANUP_SERVICE_TAGS } from '../constants/data-cleanup.constants'
import type { KeptCleanupReason } from '../transaction/unsubscribe.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { UnusedDataSection } from './unused-data-section.types'
import type { AnyRawRecord } from '@dialecte/core'

/** A Services element the unused-data cleanup reads. */
export type CleanupServiceTag = (typeof CLEANUP_SERVICE_TAGS)[number]

export type DataCleanupCapabilityParams = {
	node: IedNode<'FCDA'> | IedNode<'DataSet'> | ControlBlockNode
	unusedData: CleanupCapabilities
	/** Control blocks that still name the data set. */
	senders?: readonly ControlBlockNode[]
	/** The data set rule of the IEDs received with the `dataflow` right, read once per call; absent: their data is kept. */
	receivedDataflow?: ReceivedDataflowRights
}

/**
 * What the cleanup knows of the IEDs received from another project with the `dataflow` right: the project holding the
 * document, and for each data set of theirs it reaches, by id, whether every client of it is this project's.
 */
export type ReceivedDataflowRights = {
	projectId: string | undefined
	allClientsOwnByDataSet: ReadonlyMap<string, boolean>
}

export type CleanupCapabilities = Pick<UnusedDataSection, 'services'>

export type DataCleanupCapability = 'modifiable' | Exclude<KeptCleanupReason, 'used'>

/** A node the Services of its IED or access point rule: its IED and its ancestry (the access point among it). */
export type ServiceHolder = {
	ied: { id: string }
	ancestry: readonly AnyRawRecord[]
}

/** A Services element of an IED, with its IED and its ancestry. */
export type ServiceEntry = ServiceHolder & { record: AnyRawRecord }

/**
 * The `dataflow` right of the IED holding a node, for the cleanup: `none` without it; `received` when the IED is another
 * project's and the rule of its data sets is known; `kept` otherwise (its publisher data stays).
 */
export type DataflowRightOfNode = 'none' | 'received' | 'kept'
