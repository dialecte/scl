import type { DataflowWriteJudge, IedContents, RawRecord } from './dataflow-writes.types'
import type { FixedIed, FixedIeds, GuardedIedRights, IedRightsRead } from './fixed-ied-writes.types'
import type { ScdFileReference } from './min-requested-scd-file/min-requested-scd-file.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { CollectedWithAncestry } from '@/v2019C1/extensions/reference/query/find/collect-with-ancestry.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * What the guard of the IEDs with an engineering right reads, once each per state of one reader whatever the batches
 * judged (the transaction's, each commit step's, each rename followed; over a transaction, made again once it writes):
 * the transaction's operations, the Header id, the guarded IEDs and the received ones (one read), every IED, the IED
 * section, and each judged IED's records; and the one judge of the received dataflow IEDs built over them.
 */
export type GuardReads = {
	query: Core.Query<Config>
	/** The transaction's operations so far, in order: where each record stood before the transaction. */
	transaction: () => readonly Scl.Operation[]
	projectId: () => Promise<string | undefined>
	/** The SCD the Header names, read with the project id in one Header read; `null` without a Header uuid. */
	scdFile: () => Promise<ScdFileReference | null>
	rights: () => Promise<GuardedIedRights>
	/** The IEDs with the `fix` or `dataflow` right received from another project, read with {@link GuardReads.rights}. */
	received: () => Promise<FixedIeds>
	ieds: () => Promise<readonly RawRecord[]>
	iedSection: () => Promise<CollectedWithAncestry>
	contentsOf: (ied: FixedIed) => Promise<IedContents>
	judge: () => DataflowWriteJudge
}

/** The guard's reads of the reader in one state, each made when first asked. */
export type GuardMemo = {
	header?: Promise<AnyRawRecord | undefined>
	rights?: Promise<IedRightsRead>
	ieds?: Promise<readonly RawRecord[]>
	iedSection?: Promise<CollectedWithAncestry>
	contentsByIed: Map<string, Promise<IedContents>>
}
