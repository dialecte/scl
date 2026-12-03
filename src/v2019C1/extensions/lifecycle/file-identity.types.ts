import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

export type CompareFileIdentityParams = {
	/** The document read first: the open one (read, or written in a transaction), or the newer revision. */
	query: Core.Query<Config> | Core.Transaction<Config>
	/** The other document: the other version, or the previous revision. */
	otherQuery: Core.Query<Config>
}

/**
 * What the Headers of two documents say of their file: the uuid each names (absent when its Header names none), and
 * whether both name the same file (`sameFile`), never so when either names none.
 */
export type FileIdentity = {
	fileUuid: string | undefined
	otherFileUuid: string | undefined
	sameFile: boolean
}

export type CompareDeviceIdentityParams = {
	/** The document read first: the open one. */
	query: Core.Query<Config> | Core.Transaction<Config>
	/** The other document: the other version of the file. */
	otherQuery: Core.Query<Config>
	/** The IED each identity is read of, by name; absent: the file's only IED. */
	iedName?: string | undefined
}

export type ReadDeviceIdentityParams = {
	query: Core.Query<Config> | Core.Transaction<Config>
	iedName: string | undefined
}

/** What names the device a document describes. */
export type DeviceIdentity = {
	/** The file uuid of its Header, only when its edition gives its file one. */
	fileUuid: string | undefined
	manufacturer: string | undefined
	type: string | undefined
}

/**
 * Whether two documents describe one device (`sameDevice`), whether both name their file (`ownIdentity`, the file uuids
 * then decide) and what each names.
 */
export type DeviceIdentityComparison = {
	sameDevice: boolean
	ownIdentity: boolean
	identity: DeviceIdentity
	otherIdentity: DeviceIdentity
}
