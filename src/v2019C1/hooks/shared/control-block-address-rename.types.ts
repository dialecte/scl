import type { Scl } from '@/v2019C1/config'
import type { TupleTargetKind } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.types'
import type { AddressNaming } from '@/v2019C1/hooks/before-commit/moves.types'
import type { AnyRawRecord } from '@dialecte/core'

/** The rename of a control block or of a logical device the addresses naming it by names follow. */
export type ControlBlockAddressRenameParams = {
	oldRecord: Scl.RawRecord<Scl.ElementsOf>
	newRecord: Scl.RawRecord<Scl.ElementsOf>
	/**
	 * The operations of the transaction: another element holding a name at any point of it counts as holding it
	 * (`holdersInTransaction`). None for a reader that is no transaction.
	 */
	transaction?: readonly Scl.Operation[]
	/**
	 * The reader is the commit's preview, which reads the rename again on the staged state after the whole transaction:
	 * an address the transaction wrote after the rename is none the rename left, and the names the renamed element and
	 * its neighbours held when the rename was made still count. False for the hook, which runs at the rename.
	 */
	replay?: boolean
}

/** The tags of the addresses of a control block. */
export type AddressTagName = 'GSE' | 'SMV'

/** An address tag and how it names its control block, read from the registry. */
export type AddressTarget = { tagName: AddressTagName; naming: AddressNaming }

/** The name a rename moves: what is renamed (a control block, `cb`, or a logical device, `ld`), its value before and after. */
export type ControlBlockAddressRename = {
	kind: Extract<TupleTargetKind, 'cb' | 'ld'>
	/** The renamed element, as the rename leaves it. */
	renamed: Scl.RawRecord<Scl.ElementsOf>
	oldValue: string
	newValue: string
	/** The address tags that may name it, with how each names its control block. */
	addressTargets: readonly AddressTarget[]
}

/** An address naming the renamed element by names alone, and the attribute of it that names it. */
export type NamesOnlyAddress = {
	target: AddressTarget
	record: AnyRawRecord
	attribute: string
}

/** Why the addresses naming a renamed control block or logical device by names were left on the former name. */
export type ControlBlockAddressNotFollowedReason =
	| 'ied-name-shared'
	| 'control-block-name-shared'
	| 'logical-device-inst-shared'

/** What a rename leaves to the addresses: the ones that name the renamed element, and why none follows, if so. */
export type ControlBlockAddressRenameRead = {
	rename: ControlBlockAddressRename
	addresses: NamesOnlyAddress[]
	notFollowedReason?: ControlBlockAddressNotFollowedReason
}
