import { isFixed } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import {
	ENGINEERING_RIGHT_ATTRIBUTE,
	FIXED_ENGINEERING_RIGHT,
} from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	FixedIed,
	FixedIeds,
	FixedIedWrite,
	SplitFixedIedWrites,
} from './fixed-ied-writes.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The IEDs of the document, as the transaction stands, with the `fix` engineering right (`isFixed`): one lookup by the
 * attribute. An engine cascade reads them once and leaves every record inside them as it is (an IED with the `fix`
 * right is never written).
 */
export async function readFixedIeds(query: Core.Query<Config>): Promise<FixedIeds> {
	const candidates = await query.findByAttributes({
		tagName: 'IED',
		attributes: { [ENGINEERING_RIGHT_ATTRIBUTE]: FIXED_ENGINEERING_RIGHT },
	})
	const fixed = new Map<string, FixedIed>()
	for (const ied of candidates) {
		if (!isFixed({ ancestry: [ied as AnyRawRecord] })) continue
		const name = readAttribute({ record: ied, name: 'name', defaults: 'none' })
		fixed.set(ied.id, { tagName: 'IED', id: ied.id, name })
	}
	return fixed
}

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
		while (top.tagName !== 'IED' && top.parent && held.has(top.parent.id)) {
			top = held.get(top.parent.id) ?? top
		}
		return top
	})
	const ancestries = await query.findAncestorsOfEach(tops, { stopAtTagName: 'IED' })
	records.forEach(function judge(record, index) {
		const top = tops[index] ?? record
		const chain = [top, ...(ancestries[index] ?? [])]
		const ied = chain.find((ancestor) => ancestor.tagName === 'IED')
		const fixed = ied ? fixedIeds.get(ied.id) : undefined
		if (fixed) found.set(record.id, fixed)
	})
	return found
}

/**
 * The operations of an engine cascade split: those whose record sits in a fix IED are left out and listed (`kept`),
 * the others kept in order. Reads as {@link readFixedIeds} and {@link fixedIedOf}.
 */
export async function splitFixedIedWrites(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[] },
): Promise<SplitFixedIedWrites> {
	const { operations } = params
	if (operations.length === 0) return { operations: [], kept: [] }
	const fixedIeds = await readFixedIeds(query)
	const records = operations.map(recordOf)
	const held = new Map(records.map((record) => [record.id, record] as const))
	const iedOf = await fixedIedOf(query, { records, fixedIeds, held })
	const split: SplitFixedIedWrites = { operations: [], kept: [] }
	for (const operation of operations) {
		const record = recordOf(operation)
		const ied = iedOf.get(record.id)
		if (!ied) {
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

function recordOf(operation: Scl.Operation): Scl.RawRecord<Scl.ElementsOf> {
	return operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
}
