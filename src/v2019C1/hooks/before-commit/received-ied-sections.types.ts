import type { CommitRefusal, CommitStepName } from './commit-plan.types'
import type { FixedKeptWrite } from './fixed-ieds.types'
import type { Scl } from '@/v2019C1/config'
import type { FixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'

/** A write the commit judges: the transaction's (no step) or an earlier step's. */
export type WrittenRecord = { operation: Scl.Operation; step: CommitStepName | undefined }

/** The received IEDs whose LN links and addresses a commit guards, and among them those with the `dataflow` right. */
export type ReceivedForCommit = { received: FixedIeds; dataflow: FixedIeds }

/** The records written under a received dataflow IED's ConnectedAP that are a GSE or SMV it may add, by id. */
export type AddressAdded = { records: ReadonlySet<string> }

/** What the step judged: the transaction's writes refused (in collect mode), the steps' writes taken back and listed. */
export type SectionWritesJudged = {
	refusals: CommitRefusal[]
	fixedKept: FixedKeptWrite[]
	withdrawn: Map<CommitStepName, Set<string>>
}

/** A GSE or SMV of the document naming a control block, with the ConnectedAP holding it. */
export type AddressNaming = {
	address: Scl.RawRecord<Scl.ElementsOf>
	connectedAp: Scl.RawRecord<Scl.ElementsOf>
}
