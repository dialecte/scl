import type { CLEANUP_SERVICE_TAGS } from '../constants/data-cleanup.constants'
import type { KeptCleanupReason } from '../transaction/unsubscribe.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { UnusedDataSection } from './unused-data-section.types'

/** A Services element the unused-data cleanup reads. */
export type CleanupServiceTag = (typeof CLEANUP_SERVICE_TAGS)[number]

export type DataCleanupCapabilityParams = {
	node: IedNode<'FCDA'> | IedNode<'DataSet'> | ControlBlockNode
	unusedData: CleanupCapabilities
	/** Control blocks that still name the data set. */
	senders?: readonly ControlBlockNode[]
}

export type CleanupCapabilities = Pick<UnusedDataSection, 'services'>

export type DataCleanupCapability = 'modifiable' | Exclude<KeptCleanupReason, 'used'>
