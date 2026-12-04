import type { Config } from '@/v2019C1/config'
import type {
	ChangeOwner,
	IedToolRestriction,
} from '@/v2019C1/extensions/lifecycle/engine/change-ownership.types'
import type {
	DecisionGroup,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/** What `markChangeOwnership` takes. */
export type MarkChangeOwnershipParams = {
	/** The report of an IED update, its decisions and other-IED impacts listed. */
	report: DiffReport
	/** The source of the update: its records are read for what the project does not hold yet. */
	sourceQuery: Core.Query<Config>
	/** The type of file the source is: the limits on the IED's own tool are told for the file of an IED tool. */
	fileType: SclFileType | undefined
}

/** What the update's context says of the IED's parts, read once for the report. */
export type OwnershipContext = {
	/** The data set entries (record ids) another IED subscribes to. */
	subscribedEntries: ReadonlySet<string>
	/** The data sets (record ids) holding an entry another IED subscribes to. */
	usedDataSets: ReadonlySet<string>
	/** The control blocks (record ids) another IED is a client of, or sending a data set another IED subscribes to. */
	usedControlBlocks: ReadonlySet<string>
	/** The groups (ids) whose removal takes away data another IED, a client or the substation section refers to. */
	referencedGroups: ReadonlySet<string>
	/** The records the nodes name, by id: the updated IED's, and the inputs of the source or of other IEDs. */
	records: ReadonlyMap<string, AnyRawRecord>
}

/** Where a tree's root sits: its instance decides the owner of a node no row of the table names. */
export type InstanceSection = 'ied' | 'communication' | 'process'

/** The owners and the limits one node touches, before the file's type decides which limits are told. */
export type OwnershipDraft = {
	owners: readonly ChangeOwner[]
	restrictions: readonly IedToolRestriction[]
	/** The node is a part of the data model: a removal of it can name data others refer to. */
	dataModel: boolean
}

/** One node to classify, with what the table reads of it. */
export type ClassifyNodeParams = {
	node: DiffNode
	section: InstanceSection
	context: OwnershipContext
	/** The node above, by node. */
	parents: ReadonlyMap<DiffNode, DiffNode>
	/** The group the node is decided in. */
	group: DecisionGroup
}

/** The tree whose records' parents are read. */
export type ParentIdsOfParams = {
	root: AnyTreeRecord
}

/** A data set's name, with the record it is told for and the parent of each record of the tree. */
export type ScopedNameParams = {
	record: AnyTreeRecord
	name: string
	parents: ReadonlyMap<string, string>
}

/** A control block, with the parent of each record of the tree. */
export type DataSetKeysOfParams = {
	record: AnyTreeRecord
	parents: ReadonlyMap<string, string>
}
