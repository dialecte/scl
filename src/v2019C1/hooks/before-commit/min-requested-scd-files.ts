import { netStampOperations } from './net-stamp-operations'

import {
	MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_IED_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS,
} from '@/v2019C1/constants'
import { readAttribute } from '@/v2019C1/helpers'
import { iedsStampedOnCreate } from '@/v2019C1/hooks/after-created/min-requested-scd-file'
import { iedsStampedOnUpdate } from '@/v2019C1/hooks/after-updated/min-requested-scd-file'
import { iedsStampedOnDelete } from '@/v2019C1/hooks/before-delete/min-requested-scd-file'
import {
	planMinRequestedScdFiles,
	readCurrentScdFile,
} from '@/v2019C1/hooks/shared/min-requested-scd-file/sync-min-requested-scd-files'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'

import type { CommitStepParams, CommitStepResult } from './commit-plan.types'
import type {
	IedsOfChangedParams,
	SettledByParams,
	StampedByParams,
} from './min-requested-scd-files.types'
import type { Scl } from '@/v2019C1/config'

/**
 * Stamps the IEDs the commit's follow-up writes reach with the current SCD, once per IED: what the delete cascades and
 * the steps before it wrote (a registration removed, a value followed to a new name, a supervision cleared) is a
 * configuration change of the IED holding it, though no hook ran for it. An IED whose list the transaction itself already wrote is left alone
 * (the hooks stamped what the caller wrote).
 */
export async function minRequestedScdFiles({ plan }: CommitStepParams): Promise<CommitStepResult> {
	// the transaction's operations hold what the cascades of the delete and the hooks wrote beside the caller's own
	const followUps = netStampOperations({
		operations: [...plan.operations, ...[...plan.staged.values()].flat()],
	})
	// nothing is read for a commit none of whose writes is of a kind an IED's configuration holds
	if (!followUps.some((operation) => holdsConfiguration({ operation }))) return { operations: [] }
	const scdFile = plan.guard ? await plan.guard.scdFile() : await readCurrentScdFile(plan.query)
	if (!scdFile) return { operations: [] }

	const settled = await iedIdsSettledBy({
		query: plan.query,
		operations: plan.operations,
		fileUuid: scdFile.fileUuid,
	})
	const iedRefs = new Map<string, Scl.Ref<'IED'>>()
	// the records changed inside an IED climb to it in one batch; every other write is read as its hook reads it
	const climbing = followUps.filter((operation) => isChangedInsideIed({ operation }))
	const climbed = await iedsOfChanged({ query: plan.query, operations: climbing })
	for (const ref of climbed) if (!settled.has(ref.id)) iedRefs.set(ref.id, ref)
	for (const operation of followUps) {
		if (climbing.includes(operation)) continue
		const stamped = await stampedBy({ query: plan.query, operation })
		for (const ref of stamped) if (!settled.has(ref.id)) iedRefs.set(ref.id, ref)
	}
	if (iedRefs.size === 0) return { operations: [] }

	const { operations } = await planMinRequestedScdFiles(plan.query, {
		iedRefs: [...iedRefs.values()],
		guard: plan.guard,
		scdFile,
	})
	return { operations }
}

/** Whether the record an operation writes is of a kind an IED's configuration holds: a trigger tag, said by the tag alone. */
function holdsConfiguration({ operation }: { operation: Scl.Operation }): boolean {
	const { tagName } = recordOfOperation({ operation })
	return (
		MIN_REQUESTED_SCD_IED_TRIGGER_TAGS.has(tagName) ||
		MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName) ||
		MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS.has(tagName)
	)
}

/** Whether an operation updates a record of an IED's own content, whose IED is the closest `IED` above it. */
function isChangedInsideIed({ operation }: { operation: Scl.Operation }): boolean {
	if (operation.status !== 'updated') return false
	const { tagName } = operation.newRecord
	return (
		MIN_REQUESTED_SCD_IED_TRIGGER_TAGS.has(tagName) &&
		!MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName) &&
		!MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS.has(tagName)
	)
}

/** The IEDs holding the records the operations updated, once each: the ancestors of all of them read in one batch. */
async function iedsOfChanged({
	query,
	operations,
}: IedsOfChangedParams): Promise<Scl.Ref<'IED'>[]> {
	if (operations.length === 0) return []
	const records = operations.flatMap((operation) =>
		operation.status === 'updated' ? [operation.newRecord] : [],
	)
	const ancestries = await query.findAncestorsOfEach(records)
	const ids = new Set<string>()
	for (const ancestry of ancestries) {
		const ied = ancestry.find((ancestor) => ancestor.tagName === 'IED')
		if (ied) ids.add(ied.id)
	}
	return [...ids].map((id) => ({ tagName: 'IED' as const, id }))
}

/** The IEDs one operation stamps, as the hook of its kind reads them. */
async function stampedBy({ query, operation }: StampedByParams): Promise<Scl.Ref<'IED'>[]> {
	if (operation.status === 'created')
		return iedsStampedOnCreate(query, { record: operation.newRecord })
	if (operation.status === 'deleted')
		return iedsStampedOnDelete(query, { record: operation.oldRecord })
	return iedsStampedOnUpdate(query, {
		oldRecord: operation.oldRecord,
		newRecord: operation.newRecord,
	})
}

/**
 * The IEDs whose list the transaction itself settled for this project's file: the owner of each entry of the file the
 * operations created, changed or deleted (its wrapper's parent: the wrapper is among the operations, else read once for
 * all). Judged on the raw operations: an entry of another project's file settles nothing.
 */
async function iedIdsSettledBy({
	query,
	operations,
	fileUuid,
}: SettledByParams): Promise<Set<string>> {
	const wrapperParents = new Map<string, string>()
	const entryWrappers = new Set<string>()
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		if (record.tagName === 'MinRequestedSCDFiles' && record.parent)
			wrapperParents.set(record.id, record.parent.id)
		if (
			record.tagName === 'MinRequestedSCDFile' &&
			record.parent &&
			isEntryOf({ operation, fileUuid })
		)
			entryWrappers.add(record.parent.id)
	}
	const unread = [...entryWrappers]
		.filter((id) => !wrapperParents.has(id))
		.map((id) => ({ tagName: 'MinRequestedSCDFiles' as const, id }))
	const read = unread.length > 0 ? await query.getRecords(unread) : []
	for (const wrapper of read) if (wrapper?.parent) wrapperParents.set(wrapper.id, wrapper.parent.id)

	const settled = new Set<string>()
	for (const wrapperId of entryWrappers) {
		const iedId = wrapperParents.get(wrapperId)
		if (iedId) settled.add(iedId)
	}
	return settled
}

/** Whether an operation writes an entry of the file, as it was or as it became. */
function isEntryOf({
	operation,
	fileUuid,
}: {
	operation: Scl.Operation
	fileUuid: string
}): boolean {
	const records = [
		operation.status === 'created' ? undefined : operation.oldRecord,
		operation.status === 'deleted' ? undefined : operation.newRecord,
	]
	return records.some(
		(record) =>
			record && readAttribute({ record, name: 'fileUuid', defaults: 'none' }) === fileUuid,
	)
}
