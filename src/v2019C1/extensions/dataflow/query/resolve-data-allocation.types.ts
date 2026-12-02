import type { DanglingLink } from '../dataflow.types'
import type { SectionNode } from './section-node.types'
import type { Scl } from '@/v2019C1/config'

/** The data a signal names on an LNode: the data object and the data attribute it writes, or the ones its path qualifier gives. */
export type SignalData = {
	doName?: string
	daName?: string
}

/** The IED an LNode is allocated to for a signal, and the uuids it reads that name nothing. */
export type SideAllocation = {
	ied: Scl.Ref<'IED'> | undefined
	dangling: readonly DanglingLink[]
}

/** A `DOS`, `SDS` or `DAS` of the process section. */
export type MappedDataNode = SectionNode<'DOS' | 'SDS' | 'DAS'>
