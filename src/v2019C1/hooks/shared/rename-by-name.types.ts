import type { Scl } from '@/v2019C1/config'
import type { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import type {
	IedRole,
	TupleReferencePair,
	TupleRole,
} from '@/v2019C1/constants/reference-pairs.types'
import type { TupleTargetKind } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.types'
import type { AnyRawRecord } from '@dialecte/core'

/** What a by-name rename follows: the name of an IED, an access point, a control block or a logical device. */
export type NamingKind = 'ied' | 'accessPoint' | 'controlBlock' | 'logicalDevice'

/** The part of a tuple address a naming kind names. */
export type NamedPart = 'ied' | Extract<TupleRole, 'accessPoint' | 'controlBlock' | 'lDevice'>

/** Derived from the definition: the element declaring the key and the selector from it to the named element. */
export type NamingScope = { holder: Scl.ElementsOf; selector: readonly Scl.ElementsOf[] }

/** The standard's part of a naming kind: what it names, the referrer roles that follow, the chain it needs. */
export type NamingKindDescriptor = {
	kind: NamingKind
	part: NamedPart
	/** What a renamed element of the kind is: an IED, or the kind of tuple target it is. */
	renamed: 'ied' | TupleTargetKind
	/** The IED roles of the referrers that follow: the IED kind writes the IED name, so only roles that carry it. */
	iedRoles: readonly ('attribute' | 'text' | 'ancestor' | 'parentAttribute')[]
	/** The other parts of the renamed element's chain a referrer must name to name it. */
	context: readonly ('ied' | 'lDevice' | 'controlBlock')[]
	sharedReason:
		| 'ied-name-shared'
		| 'access-point-name-shared'
		| 'control-block-name-shared'
		| 'logical-device-inst-shared'
}

/** The hook's verdict on a rename: the name of the kind is shared, so a reference naming it by names alone stays. */
export type SharedReason = NamingKindDescriptor['sharedReason']

/** The name a part of an address is read by: an IED's name, an access point's, a logical device's inst, a control block's. */
export type NamingPrefix =
	| 'ied-name'
	| 'access-point-name'
	| 'control-block-name'
	| 'logical-device-inst'

/**
 * Why the commit preview lists a reference a rename touched: the end state of the first part of its chain that names
 * another element than before the transaction, held by one other element, by none, or by several.
 */
export type NotFollowedReason = `${NamingPrefix}-${'held-by-another' | 'held-by-none' | 'shared'}`

type TuplePairs = typeof TUPLE_REFERENCE_PAIRS
type TupleReferrerTag = keyof TuplePairs

/**
 * A registry tag that may name a renamed part by names alone: it names its IED (by an attribute or its text), reads it
 * from its parent (an address under its `ConnectedAP`), or sits in the IED and names an access point (`ServerAt`).
 */
type ByNameTagOf<Tag extends TupleReferrerTag> = TuplePairs[Tag][number] extends infer Pair
	? Pair extends
			| { tuple: { ied: { attribute: string } | { text: true } | { parentAttribute: string } } }
			| { tuple: { ied: { ancestor: true }; accessPoint: string } }
		? Tag
		: never
	: never

/** The specified naming of an LNode, which names its specification IED by name. */
export type SpecifiedNamingTag = 'LNodeSpecNaming'

/** The tags a by-name rename may follow, or leave and list: the registry's by-name referrers and the specified naming. */
export type NotFollowedReferrerTag =
	| { [Tag in TupleReferrerTag]: ByNameTagOf<Tag> }[TupleReferrerTag]
	| SpecifiedNamingTag

/** A tag that may name a renamed part by names alone, derived from the registry. */
export type ByNameReferrer = {
	tagName: NotFollowedReferrerTag
	/** What holds the part it names: an attribute, or its text (an `IEDName` naming its IED). */
	carrier: { attribute: string } | { text: true }
	iedRole: IedRole
	/** The definition's type of its IED attribute admits the relative IED name: a record holding it is placed by position. */
	relative: boolean
	/** The pairs whose `tuple` carries the part (every pair for the IED kind), read when they apply. */
	uuidPairs: readonly TupleReferencePair[]
	/** The attributes naming the other parts of the chain the kind's context reads. */
	contextAttributes: Partial<Record<'lDevice' | 'controlBlock', string>>
	/** How the new name is written: as a tuple reference writes it (moved last), or in place. */
	write: 'tuple' | 'in-place'
	/** A referrer that follows only the rename of a specification IED. */
	onlyFor?: 'specification-ied'
}

/** What a renamed tag is followed by: its kind, its scope, the identity attribute naming it, the referrers it reaches. */
export type RenamedTag = {
	kind: NamingKindDescriptor
	scope: NamingScope
	attribute: string
	referrers: readonly ByNameReferrer[]
}

/** An update that may rename an element followed by name, read by its hook. */
export type RenameByNameParams = {
	oldRecord: Scl.RawRecord<Scl.ElementsOf>
	newRecord: Scl.RawRecord<Scl.ElementsOf>
	/** The operations of the transaction up to the update. */
	transaction: readonly Scl.Operation[]
}

/** A rename followed by name: the renamed element, its value before and after, with its kind, scope and referrers. */
export type RenameByName = RenamedTag & {
	renamed: Scl.RawRecord<Scl.ElementsOf>
	oldValue: string
	newValue: string
}

/** What the rename's chain gives the ambiguity rule: read by the follower before the verdict, or by the verdict itself. */
export type RenamedChain = {
	/** The IED holding the renamed element and its name; none for an IED rename (the renamed record is the IED). */
	ied?: AnyRawRecord
	iedName?: string
	/** The element declaring the renamed element's key (the IED, the LN0); none when it is the document's root. */
	holder?: AnyRawRecord
	/** The IEDs holding the chain's IED name now, when read already. */
	iedsNamed?: readonly AnyRawRecord[]
	/** The elements of the scope as they are now (holding the old or the new value, or not), when read already. */
	holders?: readonly AnyRawRecord[]
}

/** `iedLink`: the IED name is shared (judged for the referrers naming the IED); `renamed`: the renamed name is (all). */
export type RenameVerdict = { iedLink?: SharedReason; renamed?: SharedReason }

/** A referrer record naming the renamed element by names alone, and why it is left, if it is. */
export type ByNameReferrerRecord = {
	referrer: ByNameReferrer
	record: Scl.RawRecord<Scl.ElementsOf>
	reason?: SharedReason
}

/** What a rename leaves to its referrers: the records naming it by names alone, each with its reason, if any. */
export type RenameByNameRead = {
	rename: RenameByName
	referrers: readonly ByNameReferrerRecord[]
}

/**
 * A reference naming an element by its names alone that the transaction's renames left naming another element than
 * before: the element, the attribute a rename touched (`value` for an `IEDName` naming its IED by its text), the value it
 * holds and why: the end state of the first part of its chain that changed.
 */
export type NotFollowedReference = {
	element: Scl.Ref<NotFollowedReferrerTag>
	attribute: string
	value: string
	reason: NotFollowedReason
}

/** A referrer of a rename and the records of its tag naming the old value, before the names-only test. */
export type ReferrerRecords = {
	referrer: ByNameReferrer
	records: readonly Scl.RawRecord<Scl.ElementsOf>[]
}

/** A record naming the renamed element by names alone, with its referrer. */
export type NamedRecord = { referrer: ByNameReferrer; record: Scl.RawRecord<Scl.ElementsOf> }

/** The chain of a renamed control block or logical device, with what an address's context reads. */
export type AddressChain = RenamedChain & {
	logicalDevice: AnyRawRecord | undefined
	controlBlocks: readonly AnyRawRecord[]
}

/** One rename of a record in the transaction: where the log holds it, the name it left and the one it took. */
export type RenameStep = { at: number; oldValue: string; newValue: string }

/**
 * A record the transaction renamed, as the commit's preview reads it: its naming, its renames in order, every name it
 * held over the log (its last one included), its last staged state and where the log deleted it, if it did.
 */
export type RenamedInTransaction = {
	naming: RenamedTag
	record: Scl.RawRecord<Scl.ElementsOf>
	steps: readonly RenameStep[]
	names: readonly string[]
	deletedAt: number | undefined
}

/** The reads the commit's preview shares over its renamed records: the staged state, kept, and the log. */
export type PreviewReads = {
	operations: readonly Scl.Operation[]
	/** Every record the log holds, by id, as last staged. */
	logged: ReadonlyMap<string, AnyRawRecord>
	/** The records of a tag holding one of the values in an attribute, in the staged state. */
	byValue: (params: {
		tagName: Scl.ElementsOf
		attribute: string
		values: readonly string[]
	}) => Promise<AnyRawRecord[]>
	/** A record of the staged state, or the log's last state of one the transaction deleted. */
	record: (params: { ref: AnyRawRecord['parent'] }) => Promise<AnyRawRecord | undefined>
	/** The records of the refs, in their order: one read for those not read yet. */
	records: (params: {
		refs: readonly AnyRawRecord['parent'][]
	}) => Promise<(AnyRawRecord | undefined)[]>
	/**
	 * The ancestors of each record by its id, bottom-up to its IED: through the log first while it holds the parent, then
	 * one read up the staged state for every record not climbed yet.
	 */
	ancestorsOf: (params: {
		records: readonly AnyRawRecord[]
	}) => Promise<ReadonlyMap<string, readonly AnyRawRecord[]>>
	/** The IED a record sits in (itself for an IED), from its ancestors. */
	iedOf: (params: { record: AnyRawRecord }) => Promise<AnyRawRecord | undefined>
	/** A record's state just after the operation at `at` (`-1`: before the transaction); none when it did not exist then. */
	stateAt: (params: { at: number; record: AnyRawRecord }) => AnyRawRecord | undefined
	/** The log's records of a tag, as last staged. */
	loggedOf: (params: { tagName: string }) => readonly AnyRawRecord[]
}

/** An attribute a referrer names its target by (`null`: its text), with the tags whose rename it follows. */
export type NamingAttribute = { attribute: string | null; tags: readonly string[] }

/** The references the renames left: of the renamed records whose gate is open, and of every renamed record read. */
export type RenamesLeft = { open: RenameLeftReference[]; every: RenameLeftReference[] }

/** A reference the preview lists, with the record it is: the commit's preview splits them into kept and not followed. */
export type RenameLeftReference = {
	reference: NotFollowedReference
	record: Scl.RawRecord<Scl.ElementsOf>
	/** The name a follow would have written: the renamed element's name at the end. */
	follow: string
}
