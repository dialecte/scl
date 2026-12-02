import { ACCESS_POINT_NAME_REFERRER_TAGS } from './access-point-name-rename.constants'
import { tupleWriteOperation } from './tuple-names-operation'

import { toRawRecord } from '@dialecte/core/helpers'

import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants'
import { REGISTRATION_ACCESS_POINT_ATTRIBUTE } from '@/v2019C1/extensions/dataflow/constants/registration.constants'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { tuplePairApplies } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-pair-applies'
import { readAttribute } from '@/v2019C1/helpers'

import type { AccessPointRename, AccessPointRenameParams } from './access-point-name-rename.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { TupleReferencePair } from '@/v2019C1/constants'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * When an access point is renamed, the references naming it by `apRef` alone (an `IEDName` naming a device or a logical
 * node, a `ClientLN`, an `Association`: none has a uuid for its access point) follow its new name, so that `apRef` keeps
 * naming an access point of the IED it names. An `IEDName` naming the access point itself has its `apUuid` and follows by it.
 *
 * Nothing follows while another IED holds the name of the IED, or another access point of the IED holds the old or the new
 * name: the names then tell nothing of the access point named, and the references stay as they are (the dataflow lists the
 * `apRef` naming no access point). Reads one lookup of the IEDs by name, one of the access points by name, and one per
 * referrer tag by its `apRef`; nothing for any other rename.
 */
export async function followAccessPointRenameByName(
	query: Core.Query<Config>,
	params: AccessPointRenameParams,
): Promise<Scl.Operation[]> {
	const rename = await readAccessPointRename(query, params)
	if (!rename) return []
	const attributes = { [REGISTRATION_ACCESS_POINT_ATTRIBUTE]: rename.oldName } as never // the registry names the attribute
	const [ieds, clients, associations] = await Promise.all([
		query.findByAttributes({ tagName: 'IEDName', attributes }),
		query.findByAttributes({ tagName: 'ClientLN', attributes }),
		query.findByAttributes({ tagName: 'Association', attributes }),
	])
	const referrers = { IEDName: ieds, ClientLN: clients, Association: associations }
	return ACCESS_POINT_NAME_REFERRER_TAGS.flatMap(function operationsOfTag(tagName) {
		const pairs = TUPLE_REFERENCE_PAIRS[tagName] as readonly TupleReferencePair[]
		return referrers[tagName].flatMap(function operationOf(referrer): Scl.Operation[] {
			const record = toRawRecord(referrer) as AnyRawRecord
			return followsByName({ record, pairs, rename })
				? [
						tupleWriteOperation({
							record,
							write: {
								attributes: { [REGISTRATION_ACCESS_POINT_ATTRIBUTE]: rename.newName },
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
	const { oldRecord, newRecord } = params
	if (newRecord.tagName !== 'AccessPoint' || !newRecord.parent) return undefined
	const oldName = readAttribute({ record: oldRecord, name: 'name', defaults: 'none' })
	const newName = readAttribute({ record: newRecord, name: 'name', defaults: 'none' })
	if (!oldName || !newName || oldName === newName) return undefined
	const ied = await query.getRecord(newRecord.parent)
	const iedName = ied && readAttribute({ record: toRawRecord(ied), name: 'name', defaults: 'none' })
	if (!ied || !iedName) return undefined

	const [iedsNamed, accessPointsNamed] = await Promise.all([
		query.findByAttributes({ tagName: 'IED', attributes: { name: iedName } }),
		query.findByAttributes({ tagName: 'AccessPoint', attributes: { name: [oldName, newName] } }),
	])
	const iedNameShared = iedsNamed.some((named) => named.id !== ied.id)
	const accessPointNameShared = accessPointsNamed.some(
		(named) => named.id !== newRecord.id && named.parent?.id === ied.id,
	)
	return iedNameShared || accessPointNameShared
		? undefined
		: { ied: { tagName: 'IED', id: ied.id }, iedName, oldName, newName }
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
