import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionGroup,
	DiffReport,
	OtherIedImpact,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/** An element of another IED the update may change, with the group bringing it, before its IED is known. */
export type Candidate = Omit<OtherIedImpact, 'ied' | 'iedRef'>

/** A data set entry an update removes: what it sends and the uuids of the control blocks sending its data set. */
export type DataSetEntry = {
	lnUuid: string
	doName: string
	daName: string
	blockUuids: ReadonlySet<string>
	groupId: string
}

/** A reader of the project: the report's query or the apply's transaction. */
export type IedReader = Core.Query<Config> | Core.Transaction<Config>

/** What an IED update would change in other IEDs, and the groups bringing it: see `readOtherIedImpacts`. */
export type OtherIedImpacts = {
	impacts: OtherIedImpact[]
	/** The groups bringing a change to another IED: each waits for a decision. */
	decidingGroupIds: ReadonlySet<string>
}

/** An input of another IED subscribed to data entries of an IED's data sets send, with those entries (record ids). */
export type Subscription = {
	input: { tagName: string; id: string }
	entryIds: string[]
}

/** The groups of an IED update, and the records of the IED's tree by id: what is outside it is the specification's. */
export type MovedOutsideParams = {
	groups: readonly DecisionGroup[]
	nodesById: ReadonlyMap<string, AnyTreeRecord>
}

/** The records whose IED is read, and the name of the IED the update changes. */
export type OwningIedsParams = {
	records: readonly AnyRawRecord[]
	updated: string
	/** The IEDs of the project, read once for the report: where a name an LNode is bound to is looked up. */
	ieds: () => Promise<readonly AnyRawRecord[]>
}

/** The IED a record of another IED sits in, or names through its LNode: its name, and whether it holds the fix right. */
export type OwningIed = { name: string; fixed: boolean; ref?: Scl.Ref<'IED'> }

/** What `listOtherIedImpacts` takes: the report and the verb it is for. */
export type ListOtherIedImpactsParams = {
	report: DiffReport
	verb: 'fsd' | 'asd' | 'ssd' | 'ied'
	/** The guard's reads of the report (absent: one set for this listing). */
	guard?: GuardReads
}
