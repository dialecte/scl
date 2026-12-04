import type { DataSetClientsView } from './data-set-clients.types'
import type { DATAFLOW_WRITE_REASONS } from './dataflow-writes.constants'
import type { FixedIed } from './fixed-ied-writes.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** Why a write inside an IED received with the `dataflow` right is refused. */
export type DataflowWriteReason = (typeof DATAFLOW_WRITE_REASONS)[number]

/** A write inside such an IED: allowed, or refused with its reason. */
export type DataflowWriteVerdict = 'allowed' | DataflowWriteReason

/** Judges one write inside an IED received with the `dataflow` right. */
export type DataflowWriteJudge = (params: {
	operation: Scl.Operation
	ied: FixedIed
}) => Promise<DataflowWriteVerdict>

/** The records under a received IED, as the reader stands: by tag, and by id to climb their parents. */
export type IedContents = {
	byTag: ReadonlyMap<string, readonly RawRecord[]>
	byId: ReadonlyMap<string, RawRecord>
	ied: RawRecord | undefined
}

/** A record of any SCL element, as stored. */
export type RawRecord = Scl.RawRecord<Scl.ElementsOf>

/** What a judge reads, once each: the batch's created and deleted records, the data sets it changed, an IED's
 * records, the names of the project's IEDs. */
export type JudgeReads = {
	query: Core.Query<Config>
	created: ReadonlyMap<string, RawRecord>
	deleted: ReadonlyMap<string, RawRecord>
	changedDataSets: ReadonlySet<string>
	/** The data set name each control block whose `datSet` the batch changed named before it. */
	sentBefore: ReadonlyMap<string, string | undefined>
	/** The IED section before and after the batch, read once: a data set's clients are those of either. */
	clientViews: () => Promise<readonly DataSetClientsView[]>
	/** The verdict on a data set changed, judged once per judge. */
	dataSetVerdict: (params: { dataSet: RawRecord; ied: FixedIed }) => Promise<DataflowWriteVerdict>
	contentsOf: (ied: FixedIed) => Promise<IedContents>
	ownNames: () => Promise<ReadonlySet<string>>
}

/** The Services element ruling a record, with the access point it rules (none: the whole IED). */
export type RuledCapability = { capability: RawRecord | undefined; scope: RawRecord | undefined }
