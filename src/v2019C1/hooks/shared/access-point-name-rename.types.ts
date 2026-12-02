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
