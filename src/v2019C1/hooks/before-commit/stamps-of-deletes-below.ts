import {
	STAMP_ANCHOR_TAGS,
	STAMP_AP_UUID_ATTRIBUTE,
	STAMPLESS_UNDER_CONNECTED_AP_TAG,
} from './stamps-of-deletes-below.constants'

import { toRef } from '@dialecte/core/helpers'

import {
	MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS,
} from '@/v2019C1/constants'
import { ACCESS_POINT_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute } from '@/v2019C1/helpers'
import { iedsOfConnectedAps } from '@/v2019C1/hooks/shared/min-requested-scd-file/resolve-affected-ieds'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'

import type { StampAnchor } from './stamps-of-deletes-below.types'
import type { Scl } from '@/v2019C1/config'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * Whether a deleted record sits below a SubNetwork or ConnectedAP (not one itself) and is content that stamps the IEDs
 * there: its stamps are read on that element ({@link readIedsStampedByDeletesBelow}), the record being gone.
 */
export function isDeletedBelowAnchor(params: { operation: Scl.Operation }): boolean {
	const { operation } = params
	if (operation.status !== 'deleted') return false
	const { tagName } = operation.oldRecord
	if (STAMP_ANCHOR_TAGS.has(tagName)) return false
	return (
		MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS.has(tagName) ||
		MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName)
	)
}

/**
 * The IEDs the deletes below a SubNetwork or ConnectedAP stamp, as the delete hook read them in the transaction: each
 * deleted record's old parents walked step by step through the records the transaction holds up to the SubNetwork or
 * ConnectedAP that stays (one the transaction deletes stamps on its own delete; a record under a `PhysConn` stamps
 * nothing); then the IEDs of each: every ConnectedAP of a subnetwork, or the ConnectedAP itself
 * ({@link iedsOfConnectedAps}). Reads: those elements in
 * one read, the ConnectedAPs of the subnetworks in one, the access points once when one is named by uuid, and the
 * guard's IEDs.
 */
export async function readIedsStampedByDeletesBelow(params: {
	guard: GuardReads
	operations: ReadonlyArray<Scl.Operation>
}): Promise<Scl.Ref<'IED'>[]> {
	const { guard, operations } = params
	const held = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	const deleted = new Set<string>()
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		held.set(record.id, record)
		if (operation.status === 'deleted') deleted.add(record.id)
	}
	const anchors = new Map<string, StampAnchor>()
	for (const operation of operations) {
		if (!isDeletedBelowAnchor({ operation }) || operation.status !== 'deleted') continue
		const anchor = anchorOf({ record: operation.oldRecord, held })
		if (anchor && !deleted.has(anchor.id)) anchors.set(anchor.id, anchor)
	}
	if (anchors.size === 0) return []
	const connectedAps = await readConnectedApsOf({ guard, anchors: [...anchors.values()] })
	return await ownersOf({ guard, connectedAps })
}

/** The SubNetwork or ConnectedAP above a record, its parents walked through the records held; none under a PhysConn. */
function anchorOf(params: {
	record: Scl.RawRecord<Scl.ElementsOf>
	held: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): StampAnchor | undefined {
	const { held } = params
	let parent = params.record.parent
	while (parent) {
		if (parent.tagName === STAMPLESS_UNDER_CONNECTED_AP_TAG) return undefined
		if (STAMP_ANCHOR_TAGS.has(parent.tagName)) return toRef(parent) as StampAnchor
		parent = held.get(parent.id)?.parent ?? null
	}
	return undefined
}

/** The ConnectedAPs the anchors name: a ConnectedAP itself, or those of a subnetwork; two reads in all. */
// dialecte-allow duplicate-read: reads the anchors' ConnectedAPs only; the others read every ConnectedAP or one owner
async function readConnectedApsOf(params: {
	guard: GuardReads
	anchors: readonly StampAnchor[]
}): Promise<AnyRawRecord[]> {
	const { guard, anchors } = params
	const read = (await guard.query.getRecords<Scl.ElementsOf>([...anchors])).filter(
		(record) => record !== undefined,
	)
	const childRefs = read.flatMap((record) =>
		record.tagName === 'SubNetwork'
			? record.children.filter((child) => child.tagName === 'ConnectedAP')
			: [],
	)
	const children =
		childRefs.length > 0
			? (await guard.query.getRecords<Scl.ElementsOf>(childRefs)).filter(
					(record) => record !== undefined,
				)
			: []
	return [
		...read.filter((record) => record.tagName === 'ConnectedAP'),
		...children,
	] as AnyRawRecord[]
}

/**
 * The IEDs the ConnectedAPs belong to ({@link iedsOfConnectedAps}): the access points read once when one is named by
 * uuid, the IEDs from the guard's read.
 */
async function ownersOf(params: {
	guard: GuardReads
	connectedAps: readonly AnyRawRecord[]
}): Promise<Scl.Ref<'IED'>[]> {
	const { guard, connectedAps } = params
	if (connectedAps.length === 0) return []
	const namesAccessPoint = connectedAps.some((connectedAp) =>
		readAttribute({ record: connectedAp, name: STAMP_AP_UUID_ATTRIBUTE, defaults: 'none' }),
	)
	const accessPoints = namesAccessPoint
		? ((await guard.query.getRecordsByTagName(ACCESS_POINT_TAG)) as unknown as AnyRawRecord[])
		: []
	const ieds = (await guard.ieds()) as unknown as AnyRawRecord[]
	return iedsOfConnectedAps({ connectedAps, accessPoints, ieds })
}
