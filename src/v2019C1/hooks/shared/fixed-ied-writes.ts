import { DATAFLOW_IED_REASON, FIXED_IED_REASON } from './fixed-ied-writes.constants'
import { createGuardReads } from './guard-reads'
import { readKeptDataflowWrites } from './kept-dataflow-writes'
import { recordOfOperation } from './operation-record'
import { iedsDeletedBy, readReceivedBefore, readReceivedSections } from './received-ied-sections'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'

import type {
	FixedIed,
	FixedIeds,
	FixedIedWrite,
	GuardedIedReason,
	SplitFixedIedWrites,
} from './fixed-ied-writes.types'
import type { GuardReads } from './guard-reads.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The records given that sit in one of the fix IEDs (the IED itself included), each with that IED, by record id. A
 * record's parents are first followed in memory through `held` (the records of the same batch: a wrapper created with
 * its entry is not stored yet); from the first one not held, one ancestor read per level for all the records, stopping
 * at their IED. No read without a fix IED.
 */
export async function fixedIedOf(
	query: Core.Query<Config>,
	params: {
		records: readonly Scl.RawRecord<Scl.ElementsOf>[]
		fixedIeds: FixedIeds
		held?: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
	},
): Promise<Map<string, FixedIed>> {
	const { records, fixedIeds, held = new Map() } = params
	const found = new Map<string, FixedIed>()
	if (fixedIeds.size === 0 || records.length === 0) return found
	const tops = records.map(function climbHeld(record) {
		let top = record
		while (top.tagName !== IED_TAG && top.parent && held.has(top.parent.id)) {
			top = held.get(top.parent.id) ?? top
		}
		return top
	})
	const ancestries = await query.findAncestorsOfEach(tops, { stopAtTagName: 'IED' })
	records.forEach(function judge(record, index) {
		const top = tops[index] ?? record
		const chain = [top, ...(ancestries[index] ?? [])]
		const ied = chain.find((ancestor) => ancestor.tagName === IED_TAG)
		const fixed = ied ? fixedIeds.get(ied.id) : undefined
		if (fixed) found.set(record.id, fixed)
	})
	return found
}

/**
 * The operations of an engine cascade split: those whose record sits in a fix IED, or in an IED received with the
 * `dataflow` right where they are none of the importing project's dataflow actions ({@link readKeptDataflowWrites}:
 * a children list follows its children), or in an LN link or the addresses of an IED received from another project
 * ({@link readReceivedSections}; not for an IED `causes` delete whole), are left out and listed (`kept`), the others
 * kept in order; `causes`, the writes the cascade follows, are judged with them and never split. An update of a record
 * of a received IED's LN link or addresses that the transaction created is kept in the operations too: the commit's
 * received-sections step judges it with the transaction's writes, as it judges the creation. Reads as the guard's
 * (`guard`, shared by the cascades of one reader; one lookup of the IEDs), {@link fixedIedOf} and
 * {@link readReceivedSections}.
 */
export async function splitFixedIedWrites(
	query: Core.Query<Config>,
	params: {
		operations: readonly Scl.Operation[]
		causes?: readonly Scl.Operation[]
		guard?: GuardReads
	},
): Promise<SplitFixedIedWrites> {
	const { operations, causes = [] } = params
	if (operations.length === 0) return { operations: [], kept: [] }
	const guard = params.guard ?? createGuardReads(query)
	const { fix: fixedIeds, dataflow: dataflowIeds } = await guard.rights()
	const guarded: FixedIeds = new Map([...fixedIeds, ...dataflowIeds])
	const records = operations.map((operation) => recordOfOperation({ operation }))
	const held = new Map(records.map((record) => [record.id, record] as const))
	const iedOf = await fixedIedOf(query, { records, fixedIeds: guarded, held })
	// an IED deleted whole takes its LN links and addresses with it
	const gone = iedsDeletedBy({ causes })
	const receivedFix = await readReceivedBefore({ guard, fix: fixedIeds })
	const received: FixedIeds = new Map(
		[...receivedFix, ...dataflowIeds].filter(([id]) => !gone.has(id)),
	)
	const sections = await readReceivedSections({
		guard,
		records,
		operations: [...causes, ...operations],
		received,
	})
	// the writes the cascade follows are judged with it: a reference following its IED's rename still names the project
	const allowed =
		dataflowIeds.size > 0
			? await readKeptDataflowWrites({
					judge: guard.judge(),
					operations,
					batch: [...causes, ...operations],
					iedOf,
					dataflow: dataflowIeds,
				})
			: new Set<Scl.Operation>()
	// an update of a record of a received section the transaction created is the commit's to judge, as its creation is
	const createdHere =
		sections.size > 0 ? createdBy({ transaction: guard.transaction() }) : new Set<string>()
	const split: SplitFixedIedWrites = { operations: [], kept: [] }
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		const inside = iedOf.get(record.id)
		const ied = inside ?? sections.get(record.id)?.ied
		const createdSectionUpdate =
			!inside && operation.status === 'updated' && createdHere.has(record.id)
		if (!ied || createdSectionUpdate || (inside && allowed.has(operation))) {
			split.operations.push(operation)
			continue
		}
		const kept: FixedIedWrite = {
			ied,
			record: { tagName: record.tagName, id: record.id },
			status: operation.status,
		}
		split.kept.push(kept)
	}
	return split
}

/** The ids of the records the transaction created: those whose first operation in it is a creation. */
function createdBy(params: { transaction: readonly Scl.Operation[] }): ReadonlySet<string> {
	const first = new Map<string, Scl.Operation['status']>()
	for (const operation of params.transaction) {
		const { id } = recordOfOperation({ operation })
		if (!first.has(id)) first.set(id, operation.status)
	}
	return new Set([...first].flatMap(([id, status]) => (status === 'created' ? [id] : [])))
}

/**
 * Why each write given would be left out of an engine cascade ({@link splitFixedIedWrites}), by record id: the
 * `fix` right of its IED, or the `dataflow` right of an IED received from another project. A write absent is written.
 */
export async function readGuardedIedReasons(
	query: Core.Query<Config>,
	params: {
		operations: readonly Scl.Operation[]
		causes?: readonly Scl.Operation[]
		/** The guard's reads over `query`, shared by the reads of one update (absent: one set for this call). */
		guard?: GuardReads
	},
): Promise<Map<string, GuardedIedReason>> {
	const reasons = new Map<string, GuardedIedReason>()
	if (params.operations.length === 0) return reasons
	const guard = params.guard ?? createGuardReads(query)
	const { kept } = await splitFixedIedWrites(query, { ...params, guard })
	const { fix } = await guard.rights()
	for (const write of kept) {
		reasons.set(write.record.id, fix.has(write.ied.id) ? FIXED_IED_REASON : DATAFLOW_IED_REASON)
	}
	return reasons
}

/** The write a cascade makes to a record: deleted, or the attributes named removed from it. */
export function cascadeWriteOf(params: {
	record: Scl.RawRecord<Scl.ElementsOf>
	cleared?: readonly string[]
}): Scl.Operation {
	const { record, cleared } = params
	if (!cleared) return { status: 'deleted', oldRecord: record, newRecord: undefined }
	const attributes = record.attributes.filter((attribute) => !cleared.includes(attribute.name))
	return { status: 'updated', oldRecord: record, newRecord: { ...record, attributes } }
}
