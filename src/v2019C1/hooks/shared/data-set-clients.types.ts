import type { RawRecord } from './dataflow-writes.types'
import type { IedNode, IedSection } from '@/v2019C1/extensions/dataflow/query/ied-section.types'

/** One view of the IED section with the ExtRefs naming each of its control blocks, by control block id. */
export type DataSetClientsView = {
	iedSection: IedSection
	extRefsByControlBlock: ReadonlyMap<string, readonly IedNode<'ExtRef'>[]>
}

/** What `clientsOfDataSet` reads: the data set, the views of the document, the log control blocks of its node. */
export type ClientsOfDataSetParams = {
	dataSet: RawRecord
	views: readonly DataSetClientsView[]
	logControls: readonly RawRecord[]
}
