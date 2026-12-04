import { refuseWith } from './commit-refusal'
import { isFreeInstanceRegistration, readOwnFixIeds } from './fixed-ieds-registrations'

import {
	MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS,
} from '@/v2019C1/constants'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { isFixed } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { iedsStampedOnCreate } from '@/v2019C1/hooks/after-created/min-requested-scd-file'
import { iedsStampedOnUpdate } from '@/v2019C1/hooks/after-updated/min-requested-scd-file'
import { iedsStampedOnDelete } from '@/v2019C1/hooks/before-delete/min-requested-scd-file'
import { listAccessPointRenameNotFollowed } from '@/v2019C1/hooks/shared/access-point-name-rename'
import { fixedIedOf, readFixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes'
import { planMinRequestedScdFiles } from '@/v2019C1/hooks/shared/min-requested-scd-file/sync-min-requested-scd-files'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'
import { followTupleTargetRename } from '@/v2019C1/hooks/shared/tuple-reference-rename'

import type {
	CommitRefusal,
	CommitStepName,
	CommitStepParams,
	CommitStepResult,
} from './commit-plan.types'
import type { FixedKeptWrite } from './fixed-ieds.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { NotFollowedReference } from '@/v2019C1/hooks/shared/access-point-name-rename.types'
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
	const records = written.map(({ operation }) => recordOfOperation({ operation }))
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

	const ownFixIeds = await readOwnFixIeds(query, { operations, guarded })
	const refusals: CommitRefusal[] = []
	const refusedIds = new Set<string>()
	const fixedKept = new Map<string, FixedKeptWrite>()
	const withdrawn = new Map<CommitStepName, Set<string>>()
	for (const { operation, step } of written) {
		const record = recordOfOperation({ operation })
		const ied = iedOf.get(record.id) ?? movedFrom.get(record.id)
		if (!ied) continue
		const element = { tagName: record.tagName, id: record.id }
		// a step's write inside the IED is taken back whole, its parents' children lists with it
		if (step) {
			// a record a step writes twice is listed once
			const key = `${step}|${record.id}`
			if (!fixedKept.has(key))
				fixedKept.set(key, { ied, record: element, status: operation.status, step })
			withdrawn.set(step, (withdrawn.get(step) ?? new Set()).add(record.id))
			continue
		}
		// a parent's children list gaining or losing a child follows that child's own write, refused on its own; the same
		// children in another order is a write of the parent
		if (isChildFollower({ operation }) || refusedIds.has(record.id)) continue
		// a subscriber registered in a free control block instance is the one write a fix IED takes (6.md:4543)
		if (await isFreeInstanceRegistration(query, { operations, operation, ied, ownFixIeds }))
			continue
		refusedIds.add(record.id)
		const refusal: CommitRefusal = {
			key: 'IED_FIXED_WRITTEN',
			code: SCL_ERRORS.IED_FIXED_WRITTEN.code,
			meta: { ied, record: element, status: operation.status },
			detail: `the transaction writes ${record.tagName} "${record.id}" (${operation.status}) inside the IED ${ied.name ?? ied.id}, whose engineering right is fix`,
		}
		if (!collect) return refuseWith({ refusal })
		refusals.push(refusal)
	}
	return { operations: [], state: { fixedKept: [...fixedKept.values()] }, refusals, withdrawn }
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
		const record = recordOfOperation({ operation })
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
	// no fix IED, no reference left in one
	const fixedIeds = await readFixedIeds(query)
	if (fixedIeds.size === 0) return []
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

/**
 * The references an access point's rename of the transaction left on its former name because its names could not tell
 * it from another access point (the rename hook drops its list): each renamed access point's rename read again on the
 * staged state, each reference once. Read by the commit's preview only.
 */
export async function readRenameNotFollowed(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<NotFollowedReference[]> {
	const changed = new Map<
		string,
		{ oldRecord: Scl.RawRecord<Scl.ElementsOf>; newRecord: Scl.RawRecord<Scl.ElementsOf> }
	>()
	for (const operation of params.operations) {
		if (operation.status !== 'updated' || operation.newRecord.tagName !== 'AccessPoint') continue
		const id = operation.newRecord.id
		const oldRecord = changed.get(id)?.oldRecord ?? operation.oldRecord
		changed.set(id, { oldRecord, newRecord: operation.newRecord })
	}
	const listed = new Map<string, NotFollowedReference>()
	for (const pair of changed.values()) {
		for (const reference of await listAccessPointRenameNotFollowed(query, pair)) {
			if (!listed.has(reference.element.id)) listed.set(reference.element.id, reference)
		}
	}
	return [...listed.values()]
}

/**
 * The stamps of the current SCD the transaction's edits bring that its hooks left out of an IED with the `fix`
 * engineering right (its owner is not told this project needs a newer file): the IEDs each edit stamps, as its hook
 * reads them, planned again on the staged state; one entry per fix IED, `step: 'minRequestedScdFiles'`. Only the edits
 * of the communication section are replayed (an edit inside an IED stamps that IED alone), and nothing when no IED is
 * fix; a deleted record's IEDs are read from the record itself. Read by the commit's preview only.
 */
export async function readStampKept(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<FixedKeptWrite[]> {
	// no fix IED, nothing left out; an edit inside an IED stamps that IED only, written or refused on its own
	const fixedIeds = await readFixedIeds(query)
	if (fixedIeds.size === 0) return []
	const communicationEdits = params.operations.filter(function editsCommunication(operation) {
		const { tagName } = recordOfOperation({ operation })
		return (
			MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS.has(tagName) ||
			MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName)
		)
	})
	const iedRefs = new Map<string, Scl.Ref<'IED'>>()
	for (const operation of communicationEdits) {
		const stamped = await iedsStampedBy(query, { operation })
		for (const ref of stamped) iedRefs.set(ref.id, ref)
	}
	if (iedRefs.size === 0) return []
	const planned = await planMinRequestedScdFiles(query, {
		iedRefs: [...iedRefs.values()].filter((ref) => fixedIeds.has(ref.id)),
	})
	const byIed = new Map<string, FixedKeptWrite>()
	for (const { ied } of planned.kept) {
		if (byIed.has(ied.id)) continue
		byIed.set(ied.id, {
			ied,
			record: { tagName: ied.tagName, id: ied.id },
			status: 'updated',
			step: 'minRequestedScdFiles',
		})
	}
	return [...byIed.values()]
}

/** The IEDs an operation stamps with the current SCD, as the hook of its kind reads them. */
async function iedsStampedBy(
	query: Core.Query<Config>,
	params: { operation: Scl.Operation },
): Promise<Scl.Ref<'IED'>[]> {
	const { operation } = params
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
 * Whether an update only follows a child's own write: the record's attributes, value and parent unchanged, and its
 * children list gaining or losing children, not the same children in another order.
 */
function isChildFollower(params: { operation: Scl.Operation }): boolean {
	const { operation } = params
	if (operation.status !== 'updated') return false
	const { oldRecord, newRecord } = operation
	if (oldRecord.value !== newRecord.value || oldRecord.parent?.id !== newRecord.parent?.id)
		return false
	if (!sameAttributes({ before: oldRecord.attributes, after: newRecord.attributes })) return false
	const before = oldRecord.children.map((child) => child.id)
	const after = newRecord.children.map((child) => child.id)
	const sameSet = before.length === after.length && before.every((id) => after.includes(id))
	return !sameSet
}

/** Whether two attribute lists hold the same names with the same values, in any order. */
function sameAttributes(params: {
	before: Scl.RawRecord<Scl.ElementsOf>['attributes']
	after: Scl.RawRecord<Scl.ElementsOf>['attributes']
}): boolean {
	const { before, after } = params
	const values = new Map(before.map((attribute) => [attribute.name, attribute.value] as const))
	return (
		before.length === after.length &&
		after.every((attribute) => values.get(attribute.name) === attribute.value)
	)
}
