import type { Config, Scl } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

export type ReadIcdForkWarningsParams = {
	/** The other version of the file. */
	sourceQuery: Core.Query<Config>
	/** The open document's IED the fork updates. */
	instance: Scl.Ref<'IED'>
	/** Whether the other file is a version of the ICD by its device only. */
	version: 'not-proven' | undefined
	/** The type of the other file: a fork on an open ICD is read from an ICD. */
	fileType: SclFileType | undefined
}
