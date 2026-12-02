import {
	holdsOwnFileIdentity,
	readSclEdition,
} from '@/v2019C1/extensions/reference/transaction/source-file-edition'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	CompareDeviceIdentityParams,
	CompareFileIdentityParams,
	DeviceIdentity,
	DeviceIdentityComparison,
	FileIdentity,
	ReadDeviceIdentityParams,
} from './file-identity.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Whether two documents are versions or revisions of one file: the uuid the Header of each gives its file names it
 * across its versions and revisions. A Header naming no file names none of the other's. One Header read each.
 */
export async function compareFileIdentity(
	params: CompareFileIdentityParams,
): Promise<FileIdentity> {
	const [fileUuid, otherFileUuid] = await Promise.all([
		readFileUuid(params.query),
		readFileUuid(params.otherQuery),
	])
	return { fileUuid, otherFileUuid, sameFile: fileUuid !== undefined && fileUuid === otherFileUuid }
}

/** The uuid the Header of a document gives its file, if any. */
async function readFileUuid(
	query: Core.Query<Config> | Core.Transaction<Config>,
): Promise<string | undefined> {
	const [header] = await query.getRecordsByTagName('Header')
	if (!header) return undefined
	return readAttribute({ record: header, name: 'uuid' }) || undefined
}

/**
 * Whether two device files describe one device, which names a version of an ICD when its edition gives no file uuid.
 * When both hold their own file identity (2007 C 5 on) the file uuids are compared and nothing else; when either does
 * not (an earlier edition's Header uuid is minted on import, no identity), the device its IED describes is: the same
 * manufacturer and the same type, at least one of them given. Each IED is the one named `iedName`, else the file's
 * only one, never by position. One read of each document's root, Header and IEDs.
 */
export async function compareDeviceIdentity(
	params: CompareDeviceIdentityParams,
): Promise<DeviceIdentityComparison> {
	const [identity, otherIdentity] = await Promise.all([
		readDeviceIdentity({ query: params.query, iedName: params.iedName }),
		readDeviceIdentity({ query: params.otherQuery, iedName: params.iedName }),
	])
	const ownIdentity = identity.fileUuid !== undefined && otherIdentity.fileUuid !== undefined
	return {
		sameDevice: ownIdentity
			? identity.fileUuid === otherIdentity.fileUuid
			: identity.manufacturer === otherIdentity.manufacturer &&
				identity.type === otherIdentity.type &&
				(identity.manufacturer !== undefined || identity.type !== undefined),
		ownIdentity,
		identity,
		otherIdentity,
	}
}

/** What names the device a document describes: its file uuid when its edition gives one, the manufacturer and type of its IED. */
async function readDeviceIdentity(params: ReadDeviceIdentityParams): Promise<DeviceIdentity> {
	const { query, iedName } = params
	const [[root], [header], ieds] = await Promise.all([
		query.getRecordsByTagName('SCL'),
		query.getRecordsByTagName('Header'),
		query.getRecordsByTagName('IED'),
	])
	const ied =
		ieds.find(
			(candidate) => iedName && readAttribute({ record: candidate, name: 'name' }) === iedName,
		) ?? (ieds.length === 1 ? ieds[0] : undefined)
	const givesFileUuid = root !== undefined && holdsOwnFileIdentity(readSclEdition(root))
	return {
		fileUuid:
			givesFileUuid && header
				? readAttribute({ record: header, name: 'uuid' }) || undefined
				: undefined,
		manufacturer: ied
			? readAttribute({ record: ied, name: 'manufacturer' }) || undefined
			: undefined,
		type: ied ? readAttribute({ record: ied, name: 'type' }) || undefined : undefined,
	}
}
