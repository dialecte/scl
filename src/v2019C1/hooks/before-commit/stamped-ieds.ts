import { toRawRecord } from '@dialecte/core/helpers'

import {
	MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_IED_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS,
} from '@/v2019C1/constants'
import { iedsStampedOnCreate } from '@/v2019C1/hooks/after-created/min-requested-scd-file'
import { iedsStampedOnUpdate } from '@/v2019C1/hooks/after-updated/min-requested-scd-file'
import { iedsStampedOnDelete } from '@/v2019C1/hooks/before-delete/min-requested-scd-file'
import { iedsOfConnectedAps } from '@/v2019C1/hooks/shared/min-requested-scd-file/resolve-affected-ieds'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'

import type { StampedIedsParams, StampedTargets } from './stamped-ieds.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The IEDs the writes of a commit stamp, once each, found in batches: the records written inside an IED are climbed to
 * it in one read of their ancestors, the `ConnectedAP`s of the communication writes resolved through one read of the
 * access points and the IEDs. A deleted record is climbed to from the root of its deletion (what is deleted is no
 * longer there to walk). The writes only a hook can tell (a `SubNetwork` setting, a created IED) are read as their hook
 * reads them.
 */
export async function iedsStampedByWrites({
	query,
	operations,
}: StampedIedsParams): Promise<Scl.Ref<'IED'>[]> {
	const deleted = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	for (const operation of operations)
		if (operation.status === 'deleted') deleted.set(operation.oldRecord.id, operation.oldRecord)

	const targets = sortTargets({ operations, deleted })

	const iedIds = new Set(targets.iedIds)
	const climbedFromIed =
		targets.iedStarts.length > 0
			? await query.findAncestorsOfEach(targets.iedStarts, { stopAtTagName: 'IED' })
			: []
	for (const ancestry of climbedFromIed) {
		const ied = ancestry.find((ancestor) => ancestor.tagName === 'IED')
		if (ied) iedIds.add(ied.id)
	}

	const connectedAps = new Map<string, Scl.RawRecord<Scl.ElementsOf>>(
		targets.connectedAps.map((record) => [record.id, record]),
	)
	const climbedFromAp =
		targets.apStarts.length > 0
			? await query.findAncestorsOfEach(targets.apStarts, { stopAtTagName: 'ConnectedAP' })
			: []
	for (const ancestry of climbedFromAp) {
		const connectedAp = ancestry.find((ancestor) => ancestor.tagName === 'ConnectedAP')
		if (connectedAp) connectedAps.set(connectedAp.id, toRawRecord(connectedAp))
	}
	if (connectedAps.size > 0) {
		const accessPoints = await query.getRecordsByTagName('AccessPoint')
		const ieds = await query.getRecordsByTagName('IED')
		for (const ref of iedsOfConnectedAps({
			connectedAps: [...connectedAps.values()],
			accessPoints,
			ieds,
		}))
			iedIds.add(ref.id)
	}

	for (const operation of targets.read) {
		for (const ref of await stampedBy({ query, operation })) iedIds.add(ref.id)
	}

	// an IED the transaction deleted is stamped no more than it was before
	return [...iedIds].filter((id) => !deleted.has(id)).map((id) => ({ tagName: 'IED' as const, id }))
}

/** What each write needs to find its IED: itself, a record to climb from, a `ConnectedAP`, or its hook's own read. */
function sortTargets({
	operations,
	deleted,
}: {
	operations: ReadonlyArray<Scl.Operation>
	deleted: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): StampedTargets {
	const targets: StampedTargets = {
		iedIds: [],
		iedStarts: [],
		apStarts: [],
		connectedAps: [],
		read: [],
	}
	const iedStarts = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	const apStarts = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()

	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		const tagName: string = record.tagName
		if (
			MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS.has(tagName) ||
			(tagName === 'IED' && operation.status === 'created') ||
			(operation.status === 'updated' && MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName))
		) {
			targets.read.push(operation)
			continue
		}
		if (tagName === 'IED') {
			if (operation.status === 'updated') targets.iedIds.push(record.id)
			continue
		}
		const isCommunication = MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName)
		if (!isCommunication && !MIN_REQUESTED_SCD_IED_TRIGGER_TAGS.has(tagName)) continue
		// a connection parameter is no configuration of the IED
		if (tagName === 'P' && record.parent?.tagName === 'PhysConn') continue

		const start = operation.status === 'deleted' ? rootOfDeletion({ record, deleted }) : record
		if (!start) continue
		if (isCommunication) {
			const connectedAp = deletedConnectedApOf({ record, deleted })
			if (connectedAp) targets.connectedAps.push(connectedAp)
			else if (tagName === 'ConnectedAP') targets.connectedAps.push(record)
			else apStarts.set(start.id, start)
		} else if (start.parent?.tagName === 'IED') {
			targets.iedIds.push(start.parent.id)
		} else iedStarts.set(start.id, start)
	}
	targets.iedStarts = [...iedStarts.values()]
	targets.apStarts = [...apStarts.values()]
	return targets
}

/** The topmost record the transaction deleted above `record` (itself when its parent stays); none under a deleted IED. */
function rootOfDeletion({
	record,
	deleted,
}: {
	record: Scl.RawRecord<Scl.ElementsOf>
	deleted: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): Scl.RawRecord<Scl.ElementsOf> | undefined {
	let root = record
	while (root.parent && deleted.has(root.parent.id)) {
		const above = deleted.get(root.parent.id)
		if (!above || above.tagName === 'IED') return undefined
		root = above
	}
	return root
}

/** The `ConnectedAP` among `record` and its deleted ancestors, when the transaction deleted one. */
function deletedConnectedApOf({
	record,
	deleted,
}: {
	record: Scl.RawRecord<Scl.ElementsOf>
	deleted: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): Scl.RawRecord<Scl.ElementsOf> | undefined {
	let current: Scl.RawRecord<Scl.ElementsOf> | undefined = record
	while (current) {
		if (current.tagName === 'ConnectedAP' && deleted.has(current.id)) return current
		current = current.parent ? deleted.get(current.parent.id) : undefined
	}
	return undefined
}

/** The IEDs one write stamps, as the hook of its kind reads them. */
async function stampedBy({
	query,
	operation,
}: {
	query: StampedIedsParams['query']
	operation: Scl.Operation
}): Promise<Scl.Ref<'IED'>[]> {
	if (operation.status === 'created')
		return iedsStampedOnCreate(query, { record: operation.newRecord })
	if (operation.status === 'deleted')
		return iedsStampedOnDelete(query, { record: operation.oldRecord })
	return iedsStampedOnUpdate(query, {
		oldRecord: operation.oldRecord,
		newRecord: operation.newRecord,
	})
}
