import { netStampOperations } from './net-stamp-operations'
import { iedsStampedByWrites } from './stamped-ieds'

import {
	MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_IED_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS,
} from '@/v2019C1/constants'
import { readAttribute } from '@/v2019C1/helpers'
import {
	planMinRequestedScdFiles,
	readCurrentScdFile,
} from '@/v2019C1/hooks/shared/min-requested-scd-file/sync-min-requested-scd-files'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'

import type { CommitStepParams, CommitStepResult } from './commit-plan.types'
import type { SettledByParams } from './min-requested-scd-files.types'
import type { Scl } from '@/v2019C1/config'

/**
 * Stamps the IEDs the commit's follow-up writes reach with the current SCD, once per IED: what the delete cascades and
 * the steps before it wrote (a registration removed, a value followed to a new name, a supervision cleared) is a
 * configuration change of the IED holding it, though no hook ran for it. An IED whose list the transaction itself already wrote is left alone
 * (the hooks stamped what the caller wrote).
 */
export async function minRequestedScdFiles({
	plan,
	writes,
}: CommitStepParams): Promise<CommitStepResult> {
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
	const stamped = await iedsStampedByWrites({ query: plan.query, operations: followUps })
	const iedRefs = stamped.filter((ref) => !settled.has(ref.id))
	if (iedRefs.length === 0) return { operations: [] }

	const { operations } = await planMinRequestedScdFiles(plan.query, {
		iedRefs,
		writes,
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
