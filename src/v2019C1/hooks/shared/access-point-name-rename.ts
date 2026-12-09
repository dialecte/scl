import { ACCESS_POINT_NAME_REFERRER_TAGS, PAIRS_BY_TAG } from './access-point-name-rename.constants'
import {
	createdAfterRename,
	holdersInTransaction,
	valuesHeldInTransaction,
} from './name-holders-in-transaction'
import { tupleWriteOperation } from './tuple-names-operation'

import { toRawRecord } from '@dialecte/core/helpers'

import { REGISTRATION_ACCESS_POINT_ATTRIBUTE } from '@/v2019C1/extensions/dataflow/constants/registration.constants'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { tuplePairApplies } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-pair-applies'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	AccessPointNotFollowedReason,
	AccessPointRename,
	AccessPointRenameParams,
	NotFollowedReference,
	ReferrersOfTag,
} from './access-point-name-rename.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { TupleReferencePair } from '@/v2019C1/constants'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * When an access point is renamed, the references naming it by name alone (by `apRef`: an `IEDName` naming a device or a
 * logical node, a `ClientLN`, an `Association`, none of which has a uuid for its access point; by `apName`: a
 * `ConnectedAP` with no `apUuid`) follow its new name, so that the name keeps naming an access point of the IED they
 * name. An `IEDName` naming the access point itself, and a `ConnectedAP` with its `apUuid`, follow by the uuid.
 *
 * Nothing follows while another IED holds the name of the IED, or another access point of the IED holds the old or the new
 * name: the names then tell nothing of the access point named, and the references stay as they are (the dataflow lists the
 * `apRef` naming no access point). Another element holds a name when it holds it now or held it at any point of the
 * transaction (`holdersInTransaction`), so a later rename of the transaction never takes a reference an earlier one left.
 * Reads one lookup of the IEDs by name, one of the access points by name, and one per referrer tag by its access point
 * name; nothing for any other rename.
 */
export async function followAccessPointRenameByName(
	query: Core.Query<Config>,
	params: AccessPointRenameParams,
): Promise<Scl.Operation[]> {
	const rename = await readAccessPointRename(query, params)
	if (!rename) return []
	const referrers = await readReferrers(query, { rename, transaction: params.transaction ?? [] })
	return referrers.flatMap(function operationsOfTag({ pairs, records }) {
		return records.flatMap(function operationOf(referrer): Scl.Operation[] {
			const record = toRawRecord(referrer)
			return followsByName({ record, pairs, rename })
				? [
						tupleWriteOperation({
							record,
							write: {
								attributes: { [accessPointAttributeOf({ pairs })]: rename.newName },
								value: undefined,
							},
						}),
					]
				: []
		})
	})
}

/** The rename an update is, when it renames an access point whose names tell it from every other one; else `undefined`. */
async function readAccessPointRename(
	query: Core.Query<Config>,
	params: AccessPointRenameParams,
): Promise<AccessPointRename | undefined> {
	const read = await readRenamedAccessPoint(query, params)
	return read && !read.notFollowedReason ? read.rename : undefined
}

/**
 * The rename an update is, when it renames an access point, and the reason its names do not tell it from another one
 * (the name of its IED is shared, or another access point of the IED holds the old or the new name, now or at any point
 * of the transaction), if so.
 */
async function readRenamedAccessPoint(
	query: Core.Query<Config>,
	params: AccessPointRenameParams,
): Promise<
	{ rename: AccessPointRename; notFollowedReason?: AccessPointNotFollowedReason } | undefined
> {
	const { oldRecord, newRecord } = params
	if (newRecord.tagName !== 'AccessPoint' || !newRecord.parent) return undefined
	const oldName = readAttribute({ record: oldRecord, name: 'name', defaults: 'none' })
	const newName = readAttribute({ record: newRecord, name: 'name', defaults: 'none' })
	if (!oldName || !newName || oldName === newName) return undefined
	const ied = await query.getRecord(newRecord.parent)
	const iedName = ied && readAttribute({ record: toRawRecord(ied), name: 'name', defaults: 'none' })
	if (!ied || !iedName) return undefined

	const transaction = params.transaction ?? []
	// replayed, the access point's names over the whole transaction: one renamed twice held the names between as well
	const names = params.replay
		? [
				...new Set([
					oldName,
					newName,
					...valuesHeldInTransaction({
						operations: transaction,
						record: newRecord,
						attribute: 'name',
					}),
				]),
			]
		: [oldName, newName]
	const [iedsNamed, accessPointsNamed] = await Promise.all([
		query.findByAttributes({ tagName: 'IED', attributes: { name: iedName } }),
		query.findByAttributes({ tagName: 'AccessPoint', attributes: { name: names } }),
	])
	const rename = {
		accessPoint: { tagName: 'AccessPoint' as const, id: newRecord.id },
		ied: { tagName: 'IED' as const, id: ied.id },
		iedName,
		oldName,
		newName,
	}
	const iedsHeld = holdersInTransaction({
		operations: transaction,
		tagName: 'IED',
		attribute: 'name',
		names: [iedName],
	})
	if ([...iedsNamed, ...iedsHeld].some((named) => named.id !== ied.id))
		return { rename, notFollowedReason: 'ied-name-shared' }
	const accessPointsHeld = holdersInTransaction({
		operations: transaction,
		tagName: 'AccessPoint',
		attribute: 'name',
		names,
	})
	const accessPointNameShared = [...accessPointsNamed, ...accessPointsHeld].some(
		(named) => named.id !== newRecord.id && named.parent?.id === ied.id,
	)
	return accessPointNameShared
		? { rename, notFollowedReason: 'access-point-name-shared' }
		: { rename }
}

/**
 * The references an access point's rename left on its former name because no name could tell the access point from
 * another (the name of its IED is shared, or another access point of the IED holds the old or the new name, now or at
 * any point of the transaction): each `IEDName`, `ClientLN` and `Association` naming the old `apRef` by names alone, and
 * each `ConnectedAP` naming the old `apName` by names alone (`apName`), with the reason. A reference the transaction
 * created after the rename is none it left. Nothing for any other rename. Read from the staged state and the
 * transaction's operations, by the commit's preview only.
 */
export async function listAccessPointRenameNotFollowed(
	query: Core.Query<Config>,
	params: AccessPointRenameParams,
): Promise<NotFollowedReference[]> {
	const read = await readRenamedAccessPoint(query, params)
	if (!read?.notFollowedReason) return []
	const { rename, notFollowedReason } = read
	const referrers = await readReferrers(query, { rename, transaction: params.transaction ?? [] })
	return referrers.flatMap(function listOfTag({ tagName, pairs, records }) {
		return records.flatMap(function listed(referrer): NotFollowedReference[] {
			const record = toRawRecord(referrer)
			return followsByName({ record, pairs, rename })
				? [
						{
							element: { tagName, id: record.id },
							attribute: accessPointAttributeOf({ pairs }),
							value: rename.oldName,
							reason: notFollowedReason,
						},
					]
				: []
		})
	})
}

/** The referrers naming the old name as their access point, by tag, but those the transaction created after the rename. */
async function readReferrers(
	query: Core.Query<Config>,
	params: { rename: AccessPointRename; transaction: readonly Scl.Operation[] },
): Promise<ReferrersOfTag[]> {
	const { rename, transaction } = params
	const createdLater = createdAfterRename({
		operations: transaction,
		renamedId: rename.accessPoint.id,
		from: 'first',
	})
	const found = await Promise.all(
		ACCESS_POINT_NAME_REFERRER_TAGS.map(function searchTag(tagName) {
			// dialecte-allow query-in-loop: one search per referrer tag, each by the attribute naming its access point
			return query.findByAttributes({
				tagName,
				attributes: {
					[accessPointAttributeOf({ pairs: PAIRS_BY_TAG[tagName] })]: rename.oldName,
				} as never, // the registry names the attribute
			})
		}),
	)
	return ACCESS_POINT_NAME_REFERRER_TAGS.map((tagName, index) => ({
		tagName,
		pairs: PAIRS_BY_TAG[tagName],
		records: found[index].filter((referrer) => !createdLater.has(referrer.id)),
	}))
}

/**
 * The attribute of a referrer naming its access point: the one its registry pairs give (`apName` of a `ConnectedAP`),
 * else the registration's `apRef`.
 */
function accessPointAttributeOf(params: { pairs: readonly TupleReferencePair[] }): string {
	return (
		params.pairs.find((pair) => pair.tuple.accessPoint !== undefined)?.tuple.accessPoint ??
		REGISTRATION_ACCESS_POINT_ATTRIBUTE
	)
}

/** Whether a reference names, by its names alone, the access point renamed: its IED is the one, no uuid of its own names it. */
function followsByName(params: {
	record: AnyRawRecord
	pairs: readonly TupleReferencePair[]
	rename: AccessPointRename
}): boolean {
	const { record, pairs, rename } = params
	// no ancestry: an `iedName="@"` (the IED holding the reference) names no IED here, it never follows by name
	if (iedNameOf({ role: pairs[0].tuple.ied, record, ancestry: [] }) !== rename.iedName) return false
	// an `IEDName` naming the access point carries its uuid, which follows it
	return !pairs.some(
		(pair) =>
			pair.tuple.accessPoint !== undefined &&
			tuplePairApplies({ record, pair }) &&
			readAttribute({ record, name: pair.attribute.uuid, defaults: 'none', fullObject: true }) !==
				undefined,
	)
}
