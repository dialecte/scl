import { createDataflowWriteJudge } from './dataflow-writes'
import { recordOfOperation } from './operation-record'
import { readGuardedIedRights } from './received-dataflow-ieds'

import {
	ENGINEERING_RIGHT_ATTRIBUTE,
	FIXED_ENGINEERING_RIGHT,
	NAME_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	FixedIed,
	FixedIeds,
	FixedIedWrite,
	SplitFixedIedWrites,
} from './fixed-ied-writes.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The IEDs of the document, as the reader stands, with the `fix` engineering right: one lookup by the attribute (a
 * transaction's read cache answers a repeated one, its staged operations overlaid). An engine cascade leaves every
 * record inside them as it is (an IED with the `fix` right is never written); the commit's guard judges the right
 * before and after the whole transaction.
 */
export async function readFixedIeds(query: Core.Query<Config>): Promise<FixedIeds> {
	const ieds = await query.findByAttributes({
		tagName: IED_TAG,
		attributes: { [ENGINEERING_RIGHT_ATTRIBUTE]: FIXED_ENGINEERING_RIGHT },
	})
	return new Map(
		ieds.map(function fixedIed(ied): [string, FixedIed] {
			const name = readAttribute({ record: ied, name: NAME_ATTRIBUTE, defaults: 'none' })
			return [ied.id, { tagName: IED_TAG, id: ied.id, name }]
		}),
	)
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
 * `dataflow` right where they are none of the importing project's dataflow actions ({@link createDataflowWriteJudge}),
 * are left out and listed (`kept`), the others kept in order; `cause`, the write the cascade follows, is judged
 * with them and never split. Reads as {@link readGuardedIedRights} (one lookup of the IEDs) and {@link fixedIedOf}.
 */
export async function splitFixedIedWrites(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[]; cause?: Scl.Operation },
): Promise<SplitFixedIedWrites> {
	const { operations, cause } = params
	if (operations.length === 0) return { operations: [], kept: [] }
	const { fix: fixedIeds, dataflow: dataflowIeds } = await readGuardedIedRights(query)
	const guarded: FixedIeds = new Map([...fixedIeds, ...dataflowIeds])
	const records = operations.map((operation) => recordOfOperation({ operation }))
	const held = new Map(records.map((record) => [record.id, record] as const))
	const iedOf = await fixedIedOf(query, { records, fixedIeds: guarded, held })
	// the write the cascade follows is judged with it: a reference following its IED's rename still names the project
	const judged = cause ? [cause, ...operations] : operations
	const judge =
		dataflowIeds.size > 0 ? createDataflowWriteJudge(query, { operations: judged }) : undefined
	const split: SplitFixedIedWrites = { operations: [], kept: [] }
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		const ied = iedOf.get(record.id)
		const allowed =
			ied !== undefined && judge !== undefined && dataflowIeds.has(ied.id)
				? (await judge({ operation, ied })) === 'allowed'
				: false
		if (!ied || allowed) {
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
