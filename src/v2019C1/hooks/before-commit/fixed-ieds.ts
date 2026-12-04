import { refuseWith } from './commit-refusal'
import { isFreeInstanceRegistration, readOwnFixIeds } from './fixed-ieds-registrations'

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
import { readProjectId } from '@/v2019C1/extensions/dataflow/query/own-fix-ied'
import { isFixed } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { readAttribute } from '@/v2019C1/helpers'
import { iedsStampedOnCreate } from '@/v2019C1/hooks/after-created/min-requested-scd-file'
import { iedsStampedOnUpdate } from '@/v2019C1/hooks/after-updated/min-requested-scd-file'
import { iedsStampedOnDelete } from '@/v2019C1/hooks/before-delete/min-requested-scd-file'
import { listAccessPointRenameNotFollowed } from '@/v2019C1/hooks/shared/access-point-name-rename'
import { createDataflowWriteJudge } from '@/v2019C1/hooks/shared/dataflow-writes'
import { fixedIedOf } from '@/v2019C1/hooks/shared/fixed-ied-writes'
import { planMinRequestedScdFiles } from '@/v2019C1/hooks/shared/min-requested-scd-file/sync-min-requested-scd-files'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'
import {
	isReceivedDataflowIed,
	readGuardedIedRights,
} from '@/v2019C1/hooks/shared/received-dataflow-ieds'
import { followTupleTargetRename } from '@/v2019C1/hooks/shared/tuple-reference-rename'

import type {
	CommitRefusal,
	CommitStepName,
	CommitStepParams,
	CommitStepResult,
} from './commit-plan.types'
import type { FixedKeptWrite, GuardedIeds, WrittenInGuarded } from './fixed-ieds.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { NotFollowedReference } from '@/v2019C1/hooks/shared/access-point-name-rename.types'
import type { FixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The last step of the commit: an IED with the `fix` engineering right is never written, and an IED received from
 * another project with the `dataflow` right takes only the importing project's dataflow actions
 * ({@link createDataflowWriteJudge}). A write of the transaction inside an IED guarded for this commit
 * ({@link readGuardedIeds}) refuses it otherwise (`IED_FIXED_WRITTEN` / `IED_DATAFLOW_WRITTEN` with its reason, the
 * first in log order; in collect mode each record once, listed); a write an earlier step staged there is taken back
 * (`withdrawn`) and listed in `fixedKept` with its step. Reads: the fix IEDs once, then one ancestor read per level for every record
 * written, climbing first through the records the operations hold (a deleted subtree, a wrapper created with its entry).
 */
export async function fixedIeds({ plan }: CommitStepParams): Promise<CommitStepResult> {
	const { operations, query, staged, collect } = plan
	const { fix, dataflow } = await readGuardedIeds(query, { operations })
	if (fix.size === 0 && dataflow.size === 0) return { operations: [] }
	const guarded: FixedIeds = new Map([...fix, ...dataflow])
	const { written, iedOf } = await readWrittenInGuarded(query, { operations, staged, guarded })
	const ownFixIeds = await readOwnFixIeds(query, { operations, guarded: fix })
	// the transaction's writes follow only what it created or deleted itself; a step's, what the transaction and that
	// step did
	const judge = dataflow.size > 0 ? createDataflowWriteJudge(query, { operations }) : undefined
	const keptStepWrites = await readKeptStepWrites(query, { operations, staged, iedOf, dataflow })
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
		const verdict = judge && dataflow.has(ied.id) ? await judge({ operation, ied }) : undefined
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
	return { operations: [], state: { fixedKept: [...fixedKept.values()] }, refusals, withdrawn }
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
 * judged with the transaction's and that step's operations (a subtree the step removes follows its root). A children
 * list the step changes follows the children it gains or loses: kept when every one of them is kept.
 */
async function readKeptStepWrites(
	query: Core.Query<Config>,
	params: {
		operations: ReadonlyArray<Scl.Operation>
		staged: CommitStepParams['plan']['staged']
		iedOf: WrittenInGuarded['iedOf']
		dataflow: FixedIeds
	},
): Promise<Map<CommitStepName, Set<Scl.Operation>>> {
	const { operations, staged, iedOf, dataflow } = params
	const kept = new Map<CommitStepName, Set<Scl.Operation>>()
	if (dataflow.size === 0) return kept
	for (const [step, stepOperations] of staged) {
		const judge = createDataflowWriteJudge(query, {
			operations: [...operations, ...stepOperations],
		})
		const keptOfStep = new Set<Scl.Operation>()
		const withdrawnIds = new Set<string>()
		const followers: Scl.Operation[] = []
		for (const operation of stepOperations) {
			const record = recordOfOperation({ operation })
			const ied = iedOf.get(record.id)
			if (!ied || !dataflow.has(ied.id)) continue
			if (isChildFollower({ operation })) {
				followers.push(operation)
				continue
			}
			const verdict = await judge({ operation, ied })
			if (verdict === 'allowed') keptOfStep.add(operation)
			else withdrawnIds.add(record.id)
		}
		for (const follower of followers) {
			if (follower.status !== 'updated') continue
			const before = follower.oldRecord.children.map((child) => child.id)
			const after = follower.newRecord.children.map((child) => child.id)
			const changed = [
				...before.filter((id) => !after.includes(id)),
				...after.filter((id) => !before.includes(id)),
			]
			if (changed.every((id) => !withdrawnIds.has(id))) keptOfStep.add(follower)
		}
		kept.set(step, keptOfStep)
	}
	return kept
}

/**
 * The IEDs guarded for this commit: their `engRight` is `fix`, or `dataflow` with another project as owner
 * (`readGuardedIedRights`, one lookup), after the transaction and before it (the first old record of an IED the
 * transaction writes, else the stored one); a received IED whose owner the transaction sets or removes stays guarded
 * while it keeps the dataflow right. An IED the transaction creates, deletes, takes out of the right or puts in
 * it is not guarded: the right transfer and a whole IED's removal are no write the rule blocks.
 */
async function readGuardedIeds(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<GuardedIeds> {
	const { fix, dataflow: receivedNow } = await readGuardedIedRights(query)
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
	const projectId =
		receivedNow.size > 0 || firstOfIed.size > 0 ? await readProjectId(query) : undefined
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
 * The references a rename of the transaction left as they are inside an IED with the `fix` engineering right, or
 * received with the `dataflow` right where following is none of the project's dataflow actions (the rename hook drops
 * its list): each renamed record's rename followed again on the staged state, `step: 'renames'`,
 * each reference once. Read by the commit's preview only.
 */
export async function readRenameKept(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<FixedKeptWrite[]> {
	// no guarded IED, no reference left in one
	const guarded = await readGuardedIedRights(query)
	if (guarded.fix.size === 0 && guarded.dataflow.size === 0) return []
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
 * engineering right or received with the `dataflow` right (its owner is not told this project needs a newer file): the
 * IEDs each edit stamps, as its hook reads them, planned again on the staged state; one entry per guarded IED,
 * `step: 'minRequestedScdFiles'`. Only the edits of the communication section are replayed (an edit inside an IED
 * stamps that IED alone), and nothing when no IED is guarded; a deleted record's IEDs are read from the record itself. Read by the commit's preview only.
 */
export async function readStampKept(
	query: Core.Query<Config>,
	params: { operations: ReadonlyArray<Scl.Operation> },
): Promise<FixedKeptWrite[]> {
	// no guarded IED, nothing left out; an edit inside an IED stamps that IED only, written or refused on its own
	const { fix: fixedIeds, dataflow: dataflowIeds } = await readGuardedIedRights(query)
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
		const stamped = await iedsStampedBy(query, { operation })
		for (const ref of stamped) iedRefs.set(ref.id, ref)
	}
	if (iedRefs.size === 0) return []
	const planned = await planMinRequestedScdFiles(query, {
		iedRefs: [...iedRefs.values()].filter(
			(ref) => fixedIeds.has(ref.id) || dataflowIeds.has(ref.id),
		),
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
