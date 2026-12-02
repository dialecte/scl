import type { Scl } from '@/v2019C1/config'

/** The rename of an access point the references naming it by name follow. */
export type AccessPointRenameParams = {
	oldRecord: Scl.RawRecord<Scl.ElementsOf>
	newRecord: Scl.RawRecord<Scl.ElementsOf>
}

/** The names a rename of an access point moves: the IED holding it, its name before and after. */
export type AccessPointRename = {
	ied: Scl.Ref<'IED'>
	iedName: string
	oldName: string
	newName: string
}

/** Why the references naming a renamed access point by name were left on its former name. */
export type AccessPointNotFollowedReason = 'ied-name-shared' | 'access-point-name-shared'

/**
 * A reference naming an access point by its names alone that its renaming left on the former name: the element, its
 * `apRef` and why no name could be told from another.
 */
export type NotFollowedReference = {
	element: Scl.Ref<'IEDName' | 'ClientLN' | 'Association'>
	attribute: string
	value: string
	reason: AccessPointNotFollowedReason
}
