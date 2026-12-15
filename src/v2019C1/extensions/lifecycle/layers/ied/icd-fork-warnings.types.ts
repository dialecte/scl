import type { Config, Scl } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

export type ReadIcdForkWarningsParams = {
	/** The other version of the file, or the IID the update is read from. */
	sourceQuery: Core.Query<Config>
	/** The open document's IED the fork updates. */
	instance: Scl.Ref<'IED'>
	/** Whether the other file is a version of the ICD by its device only. */
	version: 'not-proven' | undefined
	/** The type of the other file: an ICD for a fork on an open ICD, an IID for an update of an IED of a project. */
	fileType: SclFileType | undefined
}

/** The IID, the IED of the project it updates, and the IID's type. */
export type ReadIidUpdateWarningsParams = Pick<
	ReadIcdForkWarningsParams,
	'sourceQuery' | 'instance'
> & {
	fileType: SclFileType
}
