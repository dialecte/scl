import type { CHANGE_OWNERS, IED_TOOL_RESTRICTIONS } from './change-ownership.constants'
import type { KeptAttributeReason } from './diff.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** The tool a part of an IED belongs to: the IED's own configurator, or the system configurator. */
export type ChangeOwner = (typeof CHANGE_OWNERS)[number]

/** What the IED's own tool may not change in an IED the project configured: why a change is flagged. */
export type IedToolRestriction = (typeof IED_TOOL_RESTRICTIONS)[number]

/**
 * Who owns a change, and what of the IED tool's limits it touches: information only, no decision depends on it.
 * `owners` lists both tools when the change touches parts of each; `iedToolMayNot` is absent when none applies.
 */
export type ChangeOwnership = {
	owners: readonly ChangeOwner[]
	iedToolMayNot?: readonly IedToolRestriction[]
}

/** Who may change a part of an IED, by the standard's split of engineering rights. */
export type OwnershipClass = 'system-owned' | 'device-owned' | 'shared'

/**
 * A part classified: its class, the reason a kept difference of it is listed under (absent: none is kept), and, for a
 * system-owned element, what the IED's own tool may not change of it.
 */
export type ClassifiedPart = {
	ownership: OwnershipClass
	reason?: KeptAttributeReason
	restriction?: IedToolRestriction
}

/** What a device file's Services settings say of one kind of control block (see `CONTROL_BLOCK_SETTINGS`). */
export type ControlBlockSettings = {
	settingsTag: string
	/** Setting name -> the attribute of the block it stands for. */
	attributes: ReadonlyMap<string, string>
	/** Setting name -> the child element whose attributes it stands for. */
	children: ReadonlyMap<string, string>
}

/**
 * What the device file's IED lets the system tool change, read once per walk from its tree: the settings its Services
 * mark `Conf` or `Dyn`, per access point name (`''` is the IED's own Services), per settings element, and whether it lets
 * the system tool name the logical devices.
 */
export type IedCapabilities = {
	configurableSettings: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>
	namesLogicalDevices: boolean
	/** Per access point name (`''`: the IED's own Services): what `ConfDataSet` says of the data sets. */
	confDataSet: ReadonlyMap<string, ConfDataSet>
	/** Per access point name (`''`: the IED's own Services): the supervision LNs the system tool may configure. */
	supSubscription: ReadonlyMap<string, SupSubscription>
	/** Per access point name (`''`: the IED's own Services): what `ConfLNs` says the system tool may not rename. */
	fixedLnNames: ReadonlyMap<string, ReadonlySet<LogicalNodeNaming>>
}

/** What `ConfLNs` may fix of a logical node: its `prefix` and its `inst` (`fixPrefix`, `fixLnInst`). */
export type LogicalNodeNaming = 'prefix' | 'inst'

/** `ConfDataSet`: whether the system tool may modify an existing data set (default yes), and up to how many entries. */
export type ConfDataSet = { modify: boolean; maxAttributes?: number }

/** `SupSubscription`: the most GOOSE (`maxGo`) and sampled value (`maxSv`) supervision LNs; absent or 0: none may be added. */
export type SupSubscription = { maxGo: number; maxSv: number }

/** The ownership of the device file's parts for one walk: its capabilities, as they land on its elements. */
export type OwnershipPolicy = {
	capabilities: IedCapabilities
	/**
	 * Per element of the device file (a control block, or the child holding the attributes of a setting), the attributes
	 * the system tool may configure; `'*'` stands for every attribute of the element.
	 */
	configurable: ReadonlyMap<string, ReadonlySet<string>>
	/** The `Val` of a name plate revision (`paramRev`, `valRev`), by record id: it only rises. */
	revisionValues: ReadonlySet<string>
	/** The data sets of the device file (by record id) whose structure the device fixes: its entries follow the file. */
	fixedDataSets: ReadonlySet<string>
	/** The most entries the written result of a modifiable data set may hold (`ConfDataSet@maxAttributes`), by record id. */
	entryLimits: ReadonlyMap<string, number>
	/** The `Val` of a supervision logical node of the device file (by record id), when the project's supervision stays its own. */
	supervisionValues: ReadonlySet<string>
	/** Whether the project's supervision stays its own: `Resolution.supervision` `keep-project`, given no version. */
	keepsSupervision: boolean
	/**
	 * The elements of the device file whose presence the system tool may change, by record id: a control block whose
	 * Services settings are all configurable, a supervision logical node its access point's `SupSubscription` admits.
	 */
	sharedElements: ReadonlySet<string>
	/** Per logical node of the device file (by record id), what its `ConfLNs` fixes of its naming. */
	fixedLnNames: ReadonlyMap<string, ReadonlySet<LogicalNodeNaming>>
}

export type ClassifyElementParams = {
	tagName: string
	section: 'ied' | 'communication' | 'process'
	/** The device file's element, its parent and the policy: given, the element is classified by what it holds. */
	record?: AnyTreeRecord
	parent?: AnyTreeRecord
	policy?: OwnershipPolicy
	/** The values of the device file the project may set (`ValueOwnership.settableValues`). */
	settableValues?: ReadonlyMap<string, unknown>
}

export type ClassifyAttributeParams = {
	tagName: string
	/** The record id of the device file's element. */
	recordId: string
	name: string
	policy: OwnershipPolicy
}

export type ClassifyTextParams = {
	/** The record id of the device file's `Val`. */
	valId: string
	policy: OwnershipPolicy
	/** The values of the device file the project may set (`ValueOwnership.settableValues`). */
	settableValues?: ReadonlyMap<string, unknown>
}

export type ReadOwnershipPolicyParams = {
	sourceTree: AnyTreeRecord
	capabilities: IedCapabilities
	keepsSupervision?: boolean
}

/** What the policy holds for a node and below it: the configurable settings by source record id, the revision values. */
export type PolicyParts = {
	configurable: [string, ReadonlySet<string>][]
	revisionValues: string[]
	sharedElements: string[]
	fixedLnNames: [string, ReadonlySet<LogicalNodeNaming>][]
}

/** A node of the device file, the access point it sits in (empty: the IED's) and what its Services declare. */
export type NodeInAccessPointParams = {
	node: AnyTreeRecord
	accessPoint: string
	capabilities: IedCapabilities
}

/** A data instance, with the values the project may set. */
export type SettableOnlyParams = {
	record: AnyTreeRecord
	settableValues: ReadonlyMap<string, unknown> | undefined
}
