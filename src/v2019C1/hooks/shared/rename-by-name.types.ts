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

/** Why a reference naming a renamed element by its names alone was left on the former name. */
export type NotFollowedReason = NamingKindDescriptor['sharedReason']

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

/** An update that may rename an element followed by name, read by the hook or replayed by the commit's preview. */
export type RenameByNameParams = {
	oldRecord: Scl.RawRecord<Scl.ElementsOf>
	newRecord: Scl.RawRecord<Scl.ElementsOf>
	/** The operations of the transaction: the hook's up to the update, the preview's whole. */
	transaction: readonly Scl.Operation[]
	/**
	 * The reader is the commit's preview, which reads the rename again on the staged state after the whole transaction:
	 * the rename is the record's first update changing its name, and what the transaction wrote after it is none the
	 * rename left. False for the hook, which runs at the rename.
	 */
	replay?: boolean
}

/** A rename followed by name: the renamed element, its value before and after, with its kind, scope and referrers. */
export type RenameByName = RenamedTag & {
	renamed: Scl.RawRecord<Scl.ElementsOf>
	oldValue: string
	newValue: string
	/** Replayed, the index in the transaction of the update that renamed it (its first changing the name); none in the hook. */
	at: number | undefined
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
export type RenameVerdict = { iedLink?: NotFollowedReason; renamed?: NotFollowedReason }

/** A referrer record naming the renamed element by names alone, and why it is left, if it is. */
export type ByNameReferrerRecord = {
	referrer: ByNameReferrer
	record: Scl.RawRecord<Scl.ElementsOf>
	reason?: NotFollowedReason
}

/** What a rename leaves to its referrers: the records naming it by names alone, each with its reason, if any. */
export type RenameByNameRead = {
	rename: RenameByName
	referrers: readonly ByNameReferrerRecord[]
}

/**
 * A reference naming an element by its names alone that the element's rename left on the former name: the element, the
 * attribute naming it (`value` for an `IEDName` naming its IED by its text), the former value and why no name could tell
 * the element from another.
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

/** What a reader of a rename wants: the references the rename writes (the hook) or those it leaves (the preview). */
export type Wanted = 'followed' | 'left'
