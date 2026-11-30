import { refuseWith } from './commit-refusal'

import { isFixed } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { fixedIedOf, readFixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes'
import { followTupleTargetRename } from '@/v2019C1/hooks/shared/tuple-reference-rename'

import type {
	CommitRefusal,
	CommitStepName,
	CommitStepParams,
	CommitStepResult,
} from './commit-plan.types'
import type { FixedKeptWrite } from './fixed-ieds.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { FixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The last step of the commit: an IED with the `fix` engineering right is never written. A write of the transaction
 * inside an IED guarded for this commit ({@link readGuardedIeds}) refuses it (`IED_FIXED_WRITTEN`, the first in log
 * order; in collect mode each record once, listed); a write an earlier step staged there is taken back (`withdrawn`)
 * and listed in `fixedKept` with its step. Reads: the fix IEDs once, then one ancestor read per level for every record
 * written, climbing first through the records the operations hold (a deleted subtree, a wrapper created with its entry).
 */
export async function fixedIeds({ plan }: CommitStepParams): Promise<CommitStepResult> {
	const { operations, query, staged, collect } = plan
	const guarded = await readGuardedIeds(query, { operations })
	if (guarded.size === 0) return { operations: [] }
	const written = [
		...operations.map((operation) => ({ operation, step: undefined })),
		...[...staged].flatMap(([step, stepOperations]) =>
			stepOperations.map((operation) => ({ operation, step })),
		),
	]
	const records = written.map(({ operation }) => recordOf(operation))
	const held = new Map(records.map((record) => [record.id, record] as const))
	const iedOf = await fixedIedOf(query, { records, fixedIeds: guarded, held })
	// a record moved out of a guarded IED is a write there too: judged where it was
	const movedFrom = await fixedIedOf(query, {
		records: written.flatMap(({ operation }) =>
			operation.status === 'updated' &&
			operation.oldRecord.parent?.id !== operation.newRecord.parent?.id
				? [operation.oldRecord]
				: [],
		),
		fixedIeds: guarded,
	})

	const refusals: CommitRefusal[] = []
	const refusedIds = new Set<string>()
	const fixedKept: FixedKeptWrite[] = []
	const withdrawn = new Map<CommitStepName, Set<string>>()
	for (const { operation, step } of written) {
		const record = recordOf(operation)
		const ied = iedOf.get(record.id) ?? movedFrom.get(record.id)
		// a parent's children list follows a child's own write, refused or taken back on its own
		if (!ied || isChildrenOnly(operation)) continue
		const element = { tagName: record.tagName, id: record.id }
		if (step) {
			fixedKept.push({ ied, record: element, status: operation.status, step })
			withdrawn.set(step, (withdrawn.get(step) ?? new Set()).add(record.id))
			continue
		}
		if (refusedIds.has(record.id)) continue
		refusedIds.add(record.id)
		const refusal: CommitRefusal = {
			key: 'IED_FIXED_WRITTEN',
			code: 'SCL4005',
			meta: { ied, record: element, status: operation.status },
			detail: `the transaction writes ${record.tagName} "${record.id}" (${operation.status}) inside the IED ${ied.name ?? ied.id}, whose engineering right is fix`,
		}
		if (!collect) return refuseWith({ refusal })
		refusals.push(refusal)
	}
	return { operations: [], state: { fixedKept }, refusals, withdrawn }
}

/**
 * The IEDs guarded for this commit: their `engRight` is `fix` after the transaction (`readFixedIeds`) and was before
 * it (the first old record of an IED the transaction writes, else the stored one). An IED the transaction creates,
 * deletes, takes out of the fix right or puts in it is not guarded: the right transfer and a whole IED's removal are
 * no write the rule blocks.
 */
async function readGuardedIeds(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<FixedIeds> {
	const after = await readFixedIeds(query)
	if (after.size === 0) return after
	const firstOfIed = new Map<string, Scl.Operation>()
	for (const operation of params.operations) {
		const record = recordOf(operation)
		if (record.tagName === 'IED' && !firstOfIed.has(record.id)) firstOfIed.set(record.id, operation)
	}
	return new Map(
		[...after].filter(function fixedBefore([id]) {
			const first = firstOfIed.get(id)
			if (!first) return true
			if (first.status === 'created') return false
			return isFixed({ ancestry: [first.oldRecord as AnyRawRecord] })
		}),
	)
}

/**
 * The references a rename of the transaction left as they are inside an IED with the `fix` engineering right (the
 * rename hook drops its list): each renamed record's rename followed again on the staged state, `step: 'renames'`,
 * each reference once. Read by the commit's preview only.
 */
export async function readRenameKept(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<FixedKeptWrite[]> {
	const changed = new Map<
		string,
		{ oldRecord: Scl.RawRecord<Scl.ElementsOf>; newRecord: Scl.RawRecord<Scl.ElementsOf> }
	>()
	for (const operation of params.operations) {
		if (operation.status !== 'updated') continue
		const id = operation.newRecord.id
		const oldRecord = changed.get(id)?.oldRecord ?? operation.oldRecord
		changed.set(id, { oldRecord, newRecord: operation.newRecord })
	}
	const kept = new Map<string, FixedKeptWrite>()
	for (const pair of changed.values()) {
		const followed = await followTupleTargetRename(query, pair)
		for (const write of followed.kept) {
			if (!kept.has(write.record.id)) kept.set(write.record.id, { ...write, step: 'renames' })
		}
	}
	return [...kept.values()]
}

/** Whether an update changes only the record's children list: no attribute, value or parent of its own. */
function isChildrenOnly(operation: Scl.Operation): boolean {
	if (operation.status !== 'updated') return false
	const { oldRecord, newRecord } = operation
	return (
		oldRecord.value === newRecord.value &&
		oldRecord.parent?.id === newRecord.parent?.id &&
		JSON.stringify(oldRecord.attributes) === JSON.stringify(newRecord.attributes)
	)
}

function recordOf(operation: Scl.Operation): Scl.RawRecord<Scl.ElementsOf> {
	return operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
}
