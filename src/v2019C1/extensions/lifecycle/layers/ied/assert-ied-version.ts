import {
	compareDeviceIdentity,
	compareFileIdentity,
} from '@/v2019C1/extensions/lifecycle/file-identity'
import { refuse } from '@/v2019C1/extensions/lifecycle/refusal'
import { readDocumentFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'
import { IED_ROOT_TAG } from '@/v2019C1/extensions/lifecycle/source-root/source-root.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	CheckIedVersionParams,
	IcdVersion,
	NotAVersionReason,
} from './assert-ied-version.types'
import type { Config } from '@/v2019C1/config'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'
import type * as Core from '@dialecte/core'

/**
 * The refusal, before anything is read further, of a fork on an open ISD document of a file that is not a version of it,
 * with `NOT_A_VERSION_OF_FILE`; `undefined` when it is one. The Header uuid names a file across its versions and revisions, and the IED keeps its uuid
 * from one version to the next:
 *  - the Headers name different files: `reason: 'other-file'`, `fileUuid`, `otherFileUuid` (a re-extraction of the same
 *    IED is another file). A Header naming no file names none of the open ISD: an import gives every Header a fresh
 *    uuid, so a file imported without one is another file, and the IEDs' uuids do not stand in for it;
 *  - the same file, but the open ISD holds no IED of the other file's IED uuid: `reason: 'other-ied'`, `iedUuid` (the
 *    open ISD's first IED's, which an ISD holds one of), `otherIedUuid`; a uuid neither IED carries is left out.
 * A document of another type than an ISD (a project) is not checked: its fork is a first placement. One read each of
 * the two Headers and of the open ISD's IEDs.
 */
export async function checkIedVersion(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: CheckIedVersionParams,
): Promise<Refused | undefined> {
	const { sourceQuery, otherIedUuid, operation } = params
	if ((await readDocumentFileType(query)) !== 'ISD') return undefined
	const { fileUuid, otherFileUuid, sameFile } = await compareFileIdentity({
		query,
		otherQuery: sourceQuery,
	})
	if (!sameFile)
		return notAVersion({
			reason: 'other-file',
			meta: definedOnly({ fileUuid, otherFileUuid }),
			operation,
			openFileType: 'ISD',
		})
	const iedUuids = (await query.getRecordsByTagName(IED_ROOT_TAG)).map(
		(record) => readAttribute({ record, name: 'uuid' }) || undefined,
	)
	if (otherIedUuid && iedUuids.includes(otherIedUuid)) return undefined
	const [iedUuid] = iedUuids
	return notAVersion({
		reason: 'other-ied',
		meta: definedOnly({ iedUuid, otherIedUuid }),
		operation,
		openFileType: 'ISD',
	})
}

/**
 * The refusal of a fork on an open ICD of a file that is not a version of it, with `NOT_A_VERSION_OF_FILE`; how the
 * other file is known to be one otherwise. An ICD holds one IED, whose uuid is optional and minted on import, so no
 * IED uuid is compared (`other-ied` is the ISD's):
 *  - both files hold their own file identity (2007 C 5 on): the Header uuids name one file (`proven`), else
 *    `reason: 'other-file'`, `fileUuid`, `otherFileUuid`;
 *  - otherwise the file uuids are no identity (an import mints them): the same manufacturer and type of the IED, at
 *    least one given, make it a version that is `not-proven` (T5: one device type may have several ICD files), else
 *    `reason: 'other-device'`, `manufacturer`, `type`, `otherManufacturer`, `otherType`, each when given.
 * One read of each document's root, Header and IEDs.
 */
export async function checkIcdVersion(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: CheckIedVersionParams,
): Promise<Refused | IcdVersion> {
	const { sourceQuery, iedName, operation } = params
	const { sameDevice, ownIdentity, identity, otherIdentity } = await compareDeviceIdentity({
		query,
		otherQuery: sourceQuery,
		iedName,
	})
	if (sameDevice) return { version: ownIdentity ? 'proven' : 'not-proven' }
	if (ownIdentity)
		return notAVersion({
			reason: 'other-file',
			meta: definedOnly({ fileUuid: identity.fileUuid, otherFileUuid: otherIdentity.fileUuid }),
			operation,
			openFileType: 'ICD',
		})
	return notAVersion({
		reason: 'other-device',
		meta: definedOnly({
			manufacturer: identity.manufacturer,
			type: identity.type,
			otherManufacturer: otherIdentity.manufacturer,
			otherType: otherIdentity.type,
		}),
		operation,
		openFileType: 'ICD',
	})
}

/** `NOT_A_VERSION_OF_FILE` for one reason, with what names the files or the IEDs. */
function notAVersion(params: {
	reason: NotAVersionReason
	meta: Record<string, string>
	operation: CheckIedVersionParams['operation']
	/** The type of the open document, named in the detail. */
	openFileType: 'ISD' | 'ICD'
}): Refused {
	const { reason, meta, operation, openFileType } = params
	return refuse({
		code: 'NOT_A_VERSION_OF_FILE',
		reason,
		meta: { reason, ...meta },
		detail: `${operation}: the file is not a version of the open ${openFileType} (${reason})`,
	})
}

/** The entries of a meta that hold a value: a uuid a document does not give is left out, never `undefined`. */
function definedOnly(entries: Record<string, string | undefined>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(entries).filter((entry): entry is [string, string] => entry[1] !== undefined),
	)
}
