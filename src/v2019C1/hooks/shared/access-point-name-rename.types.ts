import type { ACCESS_POINT_NAME_REFERRER_TAGS } from './access-point-name-rename.constants'
import type { ControlBlockAddressNotFollowedReason } from './control-block-address-rename.types'
import type { Scl } from '@/v2019C1/config'
import type { TupleReferencePair } from '@/v2019C1/constants'

/** The rename of an access point the references naming it by name follow. */
export type AccessPointRenameParams = {
	oldRecord: Scl.RawRecord<Scl.ElementsOf>
	newRecord: Scl.RawRecord<Scl.ElementsOf>
	/**
	 * The operations of the transaction: another element holding a name at any point of it counts as holding it
	 * (`holdersInTransaction`). None for a reader that is no transaction.
	 */
	transaction?: readonly Scl.Operation[]
	/**
	 * The reader is the commit's preview, which reads the rename again on the staged state after the whole transaction:
	 * the names the access point held over it still count, and a reference the transaction created after the rename is
	 * none it left. False for the hook, which runs at the rename.
	 */
	replay?: boolean
}

/** The names a rename of an access point moves: the access point, the IED holding it, its name before and after. */
export type AccessPointRename = {
	accessPoint: Scl.Ref<'AccessPoint'>
	ied: Scl.Ref<'IED'>
	iedName: string
	oldName: string
	newName: string
}

/** Why the references naming a renamed access point by name were left on its former name. */
export type AccessPointNotFollowedReason = 'ied-name-shared' | 'access-point-name-shared'

/**
 * A reference naming an element by its names alone that its renaming left on the former name: the element, the
 * attribute naming it (`apRef`, `apName` of a `ConnectedAP`, `cbName` or `ldInst` of a `GSE` or `SMV`) and why no name
 * could be told from another.
 */
export type NotFollowedReference = {
	element: Scl.Ref<'IEDName' | 'ClientLN' | 'Association' | 'ConnectedAP' | 'GSE' | 'SMV'>
	attribute: string
	value: string
	reason: AccessPointNotFollowedReason | ControlBlockAddressNotFollowedReason
}

/** The referrers of one tag naming the old name, with the tag's registry pairs. */
export type ReferrersOfTag = {
	tagName: (typeof ACCESS_POINT_NAME_REFERRER_TAGS)[number]
	pairs: readonly TupleReferencePair[]
	records: Scl.TrackedRecord<Scl.ElementsOf>[]
}
