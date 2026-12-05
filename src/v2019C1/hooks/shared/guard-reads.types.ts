import type { DataflowWriteJudge, IedContents, RawRecord } from './dataflow-writes.types'
import type { FixedIed, GuardedIedRights } from './fixed-ied-writes.types'
import type { Config } from '@/v2019C1/config'
import type { CollectedWithAncestry } from '@/v2019C1/extensions/reference/query/find/collect-with-ancestry.types'
import type * as Core from '@dialecte/core'

/**
 * What the guard of the IEDs with an engineering right reads, once each over one reader whatever the batches judged
 * (the transaction's, each commit step's, each rename followed): the Header id, the guarded IEDs, every IED, the IED
 * section, and each judged IED's records; and the one judge of the received dataflow IEDs built over them.
 */
export type GuardReads = {
	query: Core.Query<Config>
	projectId: () => Promise<string | undefined>
	rights: () => Promise<GuardedIedRights>
	ieds: () => Promise<readonly RawRecord[]>
	iedSection: () => Promise<CollectedWithAncestry>
	contentsOf: (ied: FixedIed) => Promise<IedContents>
	judge: () => DataflowWriteJudge
}
