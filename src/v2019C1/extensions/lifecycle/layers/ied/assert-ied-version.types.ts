import type { IedOperation } from './assert-ied-placement.types'
import type { Config } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

export type CheckIedVersionParams = {
	/** The other file, the fork takes changes over from. */
	sourceQuery: Core.Query<Config>
	/** The uuid of the other file's IED, as `checkIedSource` reads it. */
	otherIedUuid: string | undefined
	/** The name of the other file's IED: the one an ICD's device is read of. */
	iedName?: string | undefined
	/** The operation refusing, named in the error's detail. */
	operation: IedOperation
	/** The type of the open file, read once by the caller: only an open ISD is checked by `checkIedVersion`. */
	openFileType?: SclFileType | undefined
}

/**
 * Why the other file is not a version of the open ISD or ICD, or an IID not one of the IED it updates, as
 * `NOT_A_VERSION_OF_FILE` tells it in `meta.reason`.
 */
export type NotAVersionReason = 'other-file' | 'other-ied' | 'other-device' | 'other-name'

/**
 * How an open ICD knows the other file is a version of it: `proven` by the file uuid both name (an edition giving the
 * file its own identity), else, `not-proven`, by the same device (manufacturer and type).
 */
export type IcdVersion = { version: 'proven' | 'not-proven' }
