import type { DataSetClientsView } from './data-set-clients.types'
import type { DATAFLOW_WRITE_REASONS } from './dataflow-writes.constants'
import type { FixedIed } from './fixed-ied-writes.types'
import type { GuardReads } from './guard-reads.types'
import type { Scl } from '@/v2019C1/config'
import type { ValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types.types'

/** Why a write inside an IED received with the `dataflow` right is refused. */
export type DataflowWriteReason = (typeof DATAFLOW_WRITE_REASONS)[number]

/** A write inside such an IED: allowed, or refused with its reason. */
export type DataflowWriteVerdict = 'allowed' | DataflowWriteReason

/**
 * Judges one write inside an IED received with the `dataflow` right, within the batch it belongs to (the transaction's
 * operations, with a commit step's or the write a cascade follows): what the batch creates, deletes or renames.
 */
export type DataflowWriteJudge = (params: {
	operation: Scl.Operation
	ied: FixedIed
	batch: readonly Scl.Operation[]
}) => Promise<DataflowWriteVerdict>

/** The records under a received IED, as the reader stands: by tag, and by id to climb their parents. */
export type IedContents = {
	byTag: ReadonlyMap<string, readonly RawRecord[]>
	byId: ReadonlyMap<string, RawRecord>
	ied: RawRecord | undefined
}

/** A record of any SCL element, as stored. */
export type RawRecord = Scl.RawRecord<Scl.ElementsOf>

/**
 * What the judge reads for one batch: the batch's created and deleted records, the data sets it changed, how many
 * entries each data set held before the transaction, the IED section before and after it, the names of the project's IEDs; the reads over the
 * document are the guard's, shared by every batch ({@link GuardReads}).
 */
export type JudgeReads = {
	guard: GuardReads
	batch: readonly Scl.Operation[]
	created: ReadonlyMap<string, RawRecord>
	deleted: ReadonlyMap<string, RawRecord>
	changedDataSets: ReadonlySet<string>
	/** How many entries a data set held before the transaction, counted once per data set and batch. */
	entriesBefore: (params: { dataSet: RawRecord }) => number
	/** The data set name each control block whose `datSet` the batch changed named before it. */
	sentBefore: ReadonlyMap<string, string | undefined>
	/** The IED section before and after the batch: a data set's clients are those of either. */
	clientViews: () => Promise<readonly DataSetClientsView[]>
	/** The verdict on a data set changed, judged once per batch. */
	dataSetVerdict: (params: { dataSet: RawRecord; ied: FixedIed }) => Promise<DataflowWriteVerdict>
	/** The names of the project's IEDs before and after the batch. */
	ownNames: () => Promise<ReadonlySet<string>>
	/** The template's types, read once for the batch. */
	valueTypes: () => Promise<ValueTypes>
}

/** Where a `Val` written inside a received IED sits: a supervision's control block reference, or a name plate revision. */
export type ValuePlace =
	| { kind: 'supervision'; ln: RawRecord }
	| { kind: 'revision'; ln: RawRecord }

/** The Services element ruling a record, with the access point it rules (none: the whole IED). */
export type RuledCapability = { capability: RawRecord | undefined; scope: RawRecord | undefined }

/**
 * The entries (`FCDA`) the transaction or a batch wrote (`written`), and those each data set held before the
 * transaction among them (`heldBy`, by data set id).
 */
export type EntriesMoved = {
	written: ReadonlySet<string>
	heldBy: ReadonlyMap<string, ReadonlySet<string>>
}
