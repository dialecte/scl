import type { Config, Scl } from '@/v2019C1/config'
import type { ValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type { PinnedMatches } from '@/v2019C1/extensions/lifecycle/engine/match-child.types'
import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { PairedRenames } from '@/v2019C1/extensions/lifecycle/engine/pair-renames.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type {
	SlotSet,
	ValueSlot,
	ValueSlots,
} from '@/v2019C1/extensions/lifecycle/engine/value-slots.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The project's IED, the version of the device file it was placed from (the base) and the newer version, paired once for
 * an update (`readBasePairing`), all by record id:
 *  - the project is paired with the base by lineage, else by key; the base with the newer version by uuid, else by key;
 *  - the newer version's elements are told for the walk: the project element each lands on, or that it is new
 *    (`pinned`), and what the walk's own key pass would have paired is the composition of the two (`keyPairings`);
 *  - what each side did to an element is told by the pairing: the newer version dropped it, the project deleted it.
 */
export type BasePairing = {
	/** The project's elements paired with a base element (the roots included): the base element's record id. */
	projectToBase: ReadonlyMap<string, string>
	/** The base's elements by record id: what an element paired with a base element held there. */
	baseById: ReadonlyMap<string, AnyTreeRecord>
	/** The newer version's IED. */
	theirsRoot: AnyTreeRecord
	/** The project's elements by record id. */
	projectById: ReadonlyMap<string, AnyTreeRecord>
	/** The newer version's elements by record id. */
	theirsById: ReadonlyMap<string, AnyTreeRecord>
	/** Whether the update is one of a device tool's file (`IED_TOOL_FILE_TYPES`): the limits on the project's edits are told. */
	fromDeviceTool: boolean
	/** The newer version's elements paired with a base element (the roots included): the base element's record id. */
	theirsToBase: ReadonlyMap<string, string>
	/** The newer version's elements below the root: the project element each lands on, `undefined` when it is new. */
	pinned: PinnedMatches
	/** The composed pairs as a key pass's result: redirects (project uuid to newer uuid), keys, twins. */
	keyPairings: KeyPairings
	/** The newer version's uuids and the project elements they stand for: what an element the update adds names by uuid. */
	redirects: readonly RedirectMapping[]
	/** The project's elements (topmost) the base held and the newer version dropped. */
	removedByTheirs: ReadonlySet<string>
	/** Among them, the ones the project changed inside: `removed-but-changed`. */
	removedButChanged: ReadonlySet<string>
	/** The newer version's elements (topmost) whose base element the project deleted, the newer version unchanged. */
	staysDeleted: ReadonlySet<string>
	/** The data set entries among them (see `staysDeletedIn`), by the id of the data set they are in. */
	staysDeletedEntries: ReadonlyMap<string, string>
	/** Among those whose base element the project deleted, the ones the newer version changed: `deleted-but-changed`. */
	deletedButChanged: ReadonlySet<string>
	/** The data types of the three documents, read once with the pairing: what everything below takes them from. */
	valueTypes: PairedValueTypes
	/**
	 * A project data attribute instance the newer version dropped to its type default, which the base held at it too: the
	 * project keeps it, by its record id; listed as the project's change when its value differs from the default.
	 */
	holderDefaults: ReadonlyMap<string, HolderDefault>
	/** A newer version's `Val` of an instance only it and the project added: the value the base's type gives its slot. */
	baseEffective: ReadonlyMap<string, string>
	/**
	 * A project `Val` of a setting group where the base and the newer version hold one `Val` for every group, by its record
	 * id: the two values it is compared with.
	 */
	groupFallbacks: ReadonlyMap<string, GroupFallback>
	/** The newer version's `Val` for every group those compare with: left out of what the update adds, whatever the device owns. */
	consumedGroupLess: ReadonlySet<string>
	/** What moves an object reference value of the base's or the newer version's names to the project's. */
	renames: PairedRenames
	/** The newer version's `Val`s of an imported object reference: the values compared in the project's names. */
	mappableValues: ReadonlySet<string>
}

/** A project data attribute instance kept against the newer version's default: its value, the default, the base's. */
export type HolderDefault = { before: string; after: string; base: string }

/** What the base and the newer version give every setting group. */
export type GroupFallback = { base: string; theirs: string }

/** The data types of the project, of the version the IED was placed from and of the newer version. */
export type PairedValueTypes = { project: ValueTypes; base: ValueTypes; theirs: ValueTypes }

export type ReadBasePairingParams = {
	/** The version of the device file the IED was placed from. */
	baseQuery: Core.Query<Config>
	/** The newer version. */
	sourceQuery: Core.Query<Config>
	sourceIedRef: Scl.Ref<'IED'>
	/** The IED of the project the update starts from. */
	instanceRef: Scl.Ref<'IED'>
	/** The kind of file the newer version is. */
	fileType?: SclFileType
}

/** The pairing the pure pairing builds: what `readBasePairing` completes with what it reads. */
export type PairedTrees = Omit<BasePairing, 'valueTypes' | 'fromDeviceTool'>

/** The slots of the three trees' data object instances (`slotsUnder`). */
export type PairedSlots = { project: ValueSlots; base: ValueSlots; theirs: ValueSlots }

/** The three IED trees as held, the lineage index of the project and of the base, and the uuids of the base and the newer version. */
export type PairWithBaseParams = {
	projectTree: AnyTreeRecord
	baseTree: AnyTreeRecord
	theirsTree: AnyTreeRecord
	/** The project's elements by `templateUuid`. */
	projectIndex: ReadonlyMap<string, AnyTreeRecord>
	/** The base's elements by `uuid`. */
	baseIndex: ReadonlyMap<string, AnyTreeRecord>
	baseUuids: ReadonlySet<string>
	theirsUuids: ReadonlySet<string>
	/** What the types of each tree let a data object instance hold. */
	slots: PairedSlots
	valueTypes: PairedValueTypes
}

/** An element held on both sides and the pairs below it, from the base's side to the other. */
export type SubtreeChangedParams = {
	/** The base's element. */
	from: AnyTreeRecord
	/** The other side's element it is paired with (the project's, or the newer version's). */
	to: AnyTreeRecord
	/** The pairs below, by the base's record id to the other side's. */
	pairs: ReadonlyMap<string, string>
	/** A text the project's names write another way: the base's text as the project writes it, none when it names nothing renamed. */
	mapFrom?: (text: string) => string | undefined
}

export type WithBasePairingParams = {
	removalBase: RemovalBase
	/** The kind of file the newer version is. */
	fileType?: SclFileType
	sourceQuery: Core.Query<Config>
	sourceIedRef: Scl.Ref<'IED'>
	/** The IED of the project the update starts from. */
	instanceRef: Scl.Ref<'IED'>
}

export type FindBaseIedParams = {
	baseQuery: Core.Query<Config>
	lineage: string
	name: string
}

export type ComposeRedirectsParams = {
	pinned: ReadonlyMap<string, string | undefined>
	theirsById: ReadonlyMap<string, AnyTreeRecord>
	projectById: ReadonlyMap<string, AnyTreeRecord>
}

export type ComposeKeyPairingsParams = {
	pinned: ReadonlyMap<string, string | undefined>
	theirsById: ReadonlyMap<string, AnyTreeRecord>
	projectById: ReadonlyMap<string, AnyTreeRecord>
	theirsToBase: ReadonlyMap<string, string>
	baseToTheirs: ReadonlyMap<string, string>
	projectLeg: KeyPairings
	theirsLeg: KeyPairings
}

export type DiffersInContentParams = {
	from: AnyTreeRecord
	to: AnyTreeRecord
	mapFrom?: SubtreeChangedParams['mapFrom']
}

export type ContentOfParams = {
	node: AnyTreeRecord
	counterpart: AnyTreeRecord
}

export type PairedAdditionParams = {
	child: AnyTreeRecord
	projectParent: AnyTreeRecord | undefined
	projectToBase: ReadonlyMap<string, string>
	claimed: ReadonlySet<string>
	/** The slot the newer version's types give a data attribute instance, and the project's types. */
	theirsSlot: ValueSlot | undefined
	projectSlot: ValueSlot | undefined
	addedTogether: boolean
}

export type BaseSlotsOfParams = {
	child: AnyTreeRecord
	node: AnyTreeRecord
	baseParentId: string
	slots: PairedSlots
	valueTypes: PairedValueTypes
	addedTogether: ReadonlyMap<string, SlotSet | ValueSlot | undefined>
}

export type KeptAtDefaultParams = {
	child: AnyTreeRecord
	baseNode: AnyTreeRecord
	baseParentId: string
	baseToTheirs: ReadonlyMap<string, string>
	slots: PairedSlots
}
