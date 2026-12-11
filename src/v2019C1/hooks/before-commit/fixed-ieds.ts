import { refuseWith } from './commit-refusal'
import { isFreeInstanceRegistration, readOwnFixIeds } from './fixed-ieds-registrations'
import { isDeletedBelowAnchor, readIedsStampedByDeletesBelow } from './stamps-of-deletes-below'

import {
	MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS,
	MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS,
} from '@/v2019C1/constants'
import {
	DATAFLOW_ENGINEERING_RIGHT,
	ENGINEERING_RIGHT_ATTRIBUTE,
	NAME_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { isFixed } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { readAttribute } from '@/v2019C1/helpers'
import { iedsStampedOnCreate } from '@/v2019C1/hooks/after-created/min-requested-scd-file'
import { iedsStampedOnUpdate } from '@/v2019C1/hooks/after-updated/min-requested-scd-file'
import { iedsStampedOnDelete } from '@/v2019C1/hooks/before-delete/min-requested-scd-file'
import { fixedIedOf, splitFixedIedWrites } from '@/v2019C1/hooks/shared/fixed-ied-writes'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import {
	isChildFollower,
	readKeptDataflowWrites,
} from '@/v2019C1/hooks/shared/kept-dataflow-writes'
import { planMinRequestedScdFiles } from '@/v2019C1/hooks/shared/min-requested-scd-file/sync-min-requested-scd-files'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'
import { isReceivedDataflowIed } from '@/v2019C1/hooks/shared/received-dataflow-ieds'
import { createRenamePreviewReads, readRenamesLeft } from '@/v2019C1/hooks/shared/rename-by-name'
import { followTupleTargetRename } from '@/v2019C1/hooks/shared/tuple-reference-rename'

import type {
	CommitRefusal,
	CommitStepName,
	CommitStepParams,
	CommitStepResult,
} from './commit-plan.types'
import type { FixedKeptWrite, WrittenInGuarded } from './fixed-ieds.types'
import type { Scl, Config } from '@/v2019C1/config'
import type {
	FixedIed,
	FixedIeds,
	GuardedIedRights,
} from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type {
	NotFollowedReference,
	RenameLeftReference,
} from '@/v2019C1/hooks/shared/rename-by-name.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The last step of the commit: an IED with the `fix` engineering right is never written, and an IED received from
 * another project with the `dataflow` right takes only the importing project's dataflow actions
 * (the guard's one judge, `createDataflowWriteJudge`). A write of the transaction inside an IED guarded for this commit
 * ({@link readGuardedIeds}) refuses it otherwise (`IED_FIXED_WRITTEN` / `IED_DATAFLOW_WRITTEN` with its reason, the
 * first in log order; in collect mode each record once, listed); a write an earlier step staged there is taken back
 * (`withdrawn`) and listed in `fixedKept` with its step. Reads: the fix IEDs once, then one ancestor read per level for every record
 * written, climbing first through the records the operations hold (a deleted subtree, a wrapper created with its entry).
 */
export async function fixedIeds({ plan }: CommitStepParams): Promise<CommitStepResult> {
	const { operations, query, staged, collect } = plan
	// one set of reads and one judge for the whole commit, whatever the batches judged
	const guard = plan.guard ?? createGuardReads(query, { transaction: operations })
	const { fix, dataflow } = await readGuardedIeds({ guard, operations })
	if (fix.size === 0 && dataflow.size === 0) return { operations: [] }
	const guarded: FixedIeds = new Map([...fix, ...dataflow])
	const { written, iedOf } = await readWrittenInGuarded(query, { operations, staged, guarded })
	const ownFixIeds = await readOwnFixIeds(query, { operations, guarded: fix })
	// the transaction's writes follow only what it created or deleted itself; a step's, what the transaction and that
	// step did
	const judge = guard.judge()
	const keptStepWrites = await readKeptStepWrites({ guard, operations, staged, iedOf, dataflow })
	const refusals: CommitRefusal[] = []
	const refusedIds = new Set<string>()
	const fixedKept = new Map<string, FixedKeptWrite>()
	const withdrawn = new Map<CommitStepName, Set<string>>()
	for (const { operation, step } of written) {
		const record = recordOfOperation({ operation })
		const ied = iedOf.get(record.id)
		if (!ied) continue
		const element = { tagName: record.tagName, id: record.id }
		// a step's write inside the IED is taken back whole, its parents' children lists with it; a dataflow action of
		// the importing project is kept
		if (step) {
			if (keptStepWrites.get(step)?.has(operation)) continue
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
		const verdict = dataflow.has(ied.id)
			? await judge({ operation, ied, batch: operations })
			: undefined
		if (verdict !== undefined) {
			if (verdict === 'allowed') continue
			refusedIds.add(record.id)
			const refusal: CommitRefusal = {
				key: 'IED_DATAFLOW_WRITTEN',
				code: SCL_ERRORS.IED_DATAFLOW_WRITTEN.code,
				meta: { ied, record: element, status: operation.status, reason: verdict },
				detail: `the transaction writes ${record.tagName} "${record.id}" (${operation.status}) inside the IED ${ied.name ?? ied.id}, received from another project with the dataflow right: ${verdict}`,
			}
			if (!collect) return refuseWith({ refusal })
			refusals.push(refusal)
			continue
		}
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
	// the writes an earlier step took back stay listed first
	const listed = [...(plan.state.fixedKept ?? []), ...fixedKept.values()]
	return { operations: [], state: { fixedKept: listed }, refusals, withdrawn }
}

/**
 * The writes of the transaction, then of the steps, each with the guarded IED its record sits in: a record moved out of
 * a guarded IED is a write there too, judged where it was.
 */
async function readWrittenInGuarded(
	query: Core.Query<Config>,
	params: {
		operations: ReadonlyArray<Scl.Operation>
		staged: CommitStepParams['plan']['staged']
		guarded: FixedIeds
	},
): Promise<WrittenInGuarded> {
	const { operations, staged, guarded } = params
	const written = [
		...operations.map((operation) => ({ operation, step: undefined })),
		...[...staged].flatMap(([step, stepOperations]) =>
			stepOperations.map((operation) => ({ operation, step })),
		),
	]
	const records = written.map(({ operation }) => recordOfOperation({ operation }))
	const held = new Map(records.map((record) => [record.id, record] as const))
	const iedOf = await fixedIedOf(query, { records, fixedIeds: guarded, held })
	const movedFrom = await fixedIedOf(query, {
		records: written.flatMap(({ operation }) =>
			operation.status === 'updated' &&
			operation.oldRecord.parent?.id !== operation.newRecord.parent?.id
				? [operation.oldRecord]
				: [],
		),
		fixedIeds: guarded,
	})

	return { written, iedOf: new Map([...movedFrom, ...iedOf]) }
}

/**
 * The writes of each commit step inside a received dataflow IED that are dataflow actions of the importing project,
 * judged with the transaction's and that step's operations (a subtree the step removes follows its root) by the
 * commit's one judge; a children list the step changes follows its children ({@link readKeptDataflowWrites}).
 */
async function readKeptStepWrites(params: {
	guard: GuardReads
	operations: ReadonlyArray<Scl.Operation>
	staged: CommitStepParams['plan']['staged']
	iedOf: WrittenInGuarded['iedOf']
	dataflow: FixedIeds
}): Promise<Map<CommitStepName, Set<Scl.Operation>>> {
	const { guard, operations, staged, iedOf, dataflow } = params
	const kept = new Map<CommitStepName, Set<Scl.Operation>>()
	if (dataflow.size === 0) return kept
	for (const [step, stepOperations] of staged) {
		const keptOfStep = await readKeptDataflowWrites({
			judge: guard.judge(),
			operations: stepOperations,
			batch: [...operations, ...stepOperations],
			iedOf,
			dataflow,
		})
		kept.set(step, keptOfStep)
	}
	return kept
}

/**
 * The IEDs guarded for this commit: their `engRight` is `fix`, or `dataflow` with another project as owner
 * (the guard's rights, one lookup), after the transaction and before it (the first old record of an IED the
 * transaction writes, else the stored one); a received IED whose owner the transaction sets or removes stays guarded
 * while it keeps the dataflow right. An IED the transaction creates, deletes, takes out of the right or puts in
 * it is not guarded: the right transfer and a whole IED's removal are no write the rule blocks.
 */
export async function readGuardedIeds(params: {
	guard: GuardReads
	operations: ReadonlyArray<Scl.Operation>
}): Promise<GuardedIedRights> {
	const { guard } = params
	const { fix, dataflow: receivedNow } = await guard.rights()
	const firstOfIed = new Map<string, Scl.Operation>()
	const lastOfIed = new Map<string, Scl.Operation>()
	for (const operation of params.operations) {
		const record = recordOfOperation({ operation })
		if (record.tagName !== 'IED') continue
		if (!firstOfIed.has(record.id)) firstOfIed.set(record.id, operation)
		lastOfIed.set(record.id, operation)
	}
	if (fix.size === 0 && receivedNow.size === 0 && firstOfIed.size === 0)
		return { fix, dataflow: receivedNow }
	// the Header read once, the guarded rights' read answering it
	const projectId =
		receivedNow.size > 0 || firstOfIed.size > 0 ? await guard.projectId() : undefined
	// an IED received before the transaction stays guarded while it keeps the dataflow right, whatever the transaction
	// writes as its owner: ownership moves only by import
	const dataflow = new Map(receivedNow)
	for (const [id, first] of firstOfIed) {
		const last = lastOfIed.get(id)
		if (dataflow.has(id) || first.status === 'created' || last?.status !== 'updated') continue
		if (!isReceivedDataflowIed({ ied: first.oldRecord as AnyRawRecord, projectId })) continue
		const right = readAttribute({
			record: last.newRecord,
			name: ENGINEERING_RIGHT_ATTRIBUTE,
			defaults: 'none',
		})
		if (right !== DATAFLOW_ENGINEERING_RIGHT) continue
		const name = readAttribute({ record: last.newRecord, name: NAME_ATTRIBUTE, defaults: 'none' })
		dataflow.set(id, { tagName: IED_TAG, id, name })
	}
	if (fix.size === 0 && dataflow.size === 0) return { fix, dataflow }
	function guardedBefore(params: {
		ieds: FixedIeds
		heldBefore: (ied: AnyRawRecord) => boolean
	}): FixedIeds {
		const { ieds, heldBefore } = params
		return new Map(
			[...ieds].filter(function heldTheRightBefore([id]) {
				const first = firstOfIed.get(id)
				if (!first) return true
				if (first.status === 'created') return false
				return heldBefore(first.oldRecord as AnyRawRecord)
			}),
		)
	}
	return {
		fix: guardedBefore({ ieds: fix, heldBefore: (ied) => isFixed({ ancestry: [ied] }) }),
		dataflow: guardedBefore({
			ieds: dataflow,
			heldBefore: (ied) => isReceivedDataflowIed({ ied, projectId }),
		}),
	}
}

/**
 * What the commit's preview lists of the references the transaction's renames left, in one pass over one set of reads
 * (`createRenamePreviewReads`, made for this preview):
 * - `kept`: the references left as they are where the commit's guard would hold their follow back (inside an IED with
 *   the `fix` engineering right, inside an IED received with the `dataflow` right where following is none of the
 *   project's dataflow actions, in a received IED's LN link or addresses), `step: 'renames'`, once per record: the
 *   writes the guard held back when each renamed record's rename is followed again on the staged state (its uuid part
 *   among them), and every by-name reference naming another element at the end than before the transaction there
 *   (`readRenamesLeft` ungated, every renamed record read: there the guard held the follow back). With no guarded IED,
 *   the rights read alone.
 * - `notFollowed`: the references left naming another element at the end than before the transaction, of the renamed
 *   records whose gate is open (the same pass: its gate keeping a rename no other element's names cross at the cost of
 *   the lookups of those names), but those kept: a reference is in one list or the other, never both. In the order of the first rename of
 *   each renamed record, then the registry order of the referrer tags, then the lookup's order; each reference once per
 *   attribute a rename touched (a `ConnectedAP` left on its `iedName` and its `apName` is two).
 */
export async function readRenamePreview(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation>; guard: GuardReads },
): Promise<{ kept: FixedKeptWrite[]; notFollowed: NotFollowedReference[] }> {
	const { operations, guard } = params
	const reads = createRenamePreviewReads(query, { operations })
	const kept = new Map<string, FixedKeptWrite>()
	const { fix, dataflow } = await guard.rights()
	const guarded = fix.size > 0 || dataflow.size > 0
	const read = await readRenamesLeft(query, { reads, gated: !guarded })
	if (guarded) {
		for (const pair of renamesOf({ operations })) {
			const followed = await followTupleTargetRename(query, { ...pair, guard })
			for (const write of followed.kept) {
				if (!kept.has(write.record.id)) kept.set(write.record.id, { ...write, step: 'renames' })
			}
		}
		const guardedOf = await readGuardedIedOf(query, { left: read.every, guard, operations })
		for (const { record } of read.every) {
			const ied = guardedOf.get(record.id)
			if (!ied || kept.has(record.id)) continue
			kept.set(record.id, {
				ied,
				record: { tagName: record.tagName, id: record.id },
				status: 'updated',
				step: 'renames',
			})
		}
	}
	const notFollowed = read.open.flatMap(({ record, reference }) =>
		kept.has(record.id) ? [] : [reference],
	)
	return { kept: [...kept.values()], notFollowed }
}

// dialecte-allow duplicate-read: readGuardedIedReasons gives the right that keeps a write; this needs the IED the kept list names
/**
 * The guarded IED each reference left sits in, by record id, where the guard would hold back the follow the rename left
 * undone: each reference's write of the renamed element's name at the end split as the guard splits a cascade's writes
 * ({@link splitFixedIedWrites}, the transaction its causes): inside a `fix` IED; inside an IED received with the
 * `dataflow` right where it is none of the importing project's dataflow actions; in the LN link or the addresses of a
 * received IED (a record the transaction created, and an IED it deletes whole, aside). No read past the rights without a
 * guarded IED.
 */
async function readGuardedIedOf(
	query: Core.Query<Config>,
	params: {
		left: readonly RenameLeftReference[]
		guard: GuardReads
		operations: ReadonlyArray<Scl.Operation>
	},
): Promise<Map<string, FixedIed>> {
	const { left, guard, operations } = params
	const { fix, dataflow } = await guard.rights()
	if (left.length === 0 || (fix.size === 0 && dataflow.size === 0)) return new Map()
	const follows = left.map((entry) => followOf({ entry }))
	const { kept } = await splitFixedIedWrites(query, {
		operations: follows,
		causes: operations,
		guard,
	})
	return new Map(kept.map(({ record, ied }) => [record.id, ied]))
}

/** The write that would have followed a reference left: its carrier given the renamed element's name at the end. */
function followOf(params: { entry: RenameLeftReference }): Scl.Operation {
	const { record, reference, follow } = params.entry
	const { attribute } = reference
	const newRecord =
		attribute === 'value'
			? { ...record, value: follow }
			: {
					...record,
					attributes: record.attributes.map((held) =>
						held.name === attribute ? { ...held, value: follow } : held,
					),
				}
	return { status: 'updated', oldRecord: record, newRecord }
}

/** Each record the operations update, from its state before the first update to its state after the last. */
function renamesOf(params: {
	operations: ReadonlyArray<Scl.Operation>
}): { oldRecord: Scl.RawRecord<Scl.ElementsOf>; newRecord: Scl.RawRecord<Scl.ElementsOf> }[] {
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
	return [...changed.values()]
}

/**
 * The stamps of the current SCD the transaction's edits bring that its hooks left out of an IED with the `fix`
 * engineering right or received with the `dataflow` right (its owner is not told this project needs a newer file): the
 * IEDs each edit stamps, as its hook reads them, planned again on the staged state; one entry per guarded IED,
 * `step: 'minRequestedScdFiles'`. Only the edits of the communication section are replayed (an edit inside an IED
 * stamps that IED alone), and nothing when no IED is guarded; a record deleted below a SubNetwork or ConnectedAP that
 * stays stamps the IEDs read through its old parent chain ({@link readIedsStampedByDeletesBelow}). Read by the commit's
 * preview only.
 */
export async function readStampKept(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation>; guard: GuardReads },
): Promise<FixedKeptWrite[]> {
	// no guarded IED, nothing left out; an edit inside an IED stamps that IED only, written or refused on its own
	const { fix: fixedIeds, dataflow: dataflowIeds } = await params.guard.rights()
	if (fixedIeds.size === 0 && dataflowIeds.size === 0) return []
	const communicationEdits = params.operations.filter(function editsCommunication(operation) {
		const { tagName } = recordOfOperation({ operation })
		return (
			MIN_REQUESTED_SCD_SUBNETWORK_TRIGGER_TAGS.has(tagName) ||
			MIN_REQUESTED_SCD_CONNECTED_AP_TRIGGER_TAGS.has(tagName)
		)
	})
	const iedRefs = new Map<string, Scl.Ref<'IED'>>()
	for (const operation of communicationEdits) {
		// a record deleted below a subnetwork or an access point is gone: read on that element, below
		if (isDeletedBelowAnchor({ operation })) continue
		const stamped = await iedsStampedBy(query, { operation })
		for (const ref of stamped) iedRefs.set(ref.id, ref)
	}
	const stampedBelow = await readIedsStampedByDeletesBelow({
		guard: params.guard,
		operations: params.operations,
	})
	for (const ref of stampedBelow) iedRefs.set(ref.id, ref)
	if (iedRefs.size === 0) return []
	const planned = await planMinRequestedScdFiles(query, {
		iedRefs: [...iedRefs.values()].filter(
			(ref) => fixedIeds.has(ref.id) || dataflowIeds.has(ref.id),
		),
		guard: params.guard,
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
