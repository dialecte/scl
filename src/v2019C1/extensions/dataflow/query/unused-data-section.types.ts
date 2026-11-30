import type { CleanupServiceTag } from './data-cleanup-capability.types'
import type { IedNode } from './ied-section.types'

export type UnusedDataSection = {
	dataSets: readonly IedNode<'DataSet'>[]
	fcdas: readonly IedNode<'FCDA'>[]
	services: readonly IedNode<CleanupServiceTag>[]
	/** The Header id of the document: the project an IED without owner belongs to. */
	projectId: string | undefined
}
