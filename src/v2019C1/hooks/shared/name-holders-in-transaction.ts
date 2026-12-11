import { readAttribute } from '@/v2019C1/helpers'

import type { Scl } from '@/v2019C1/config'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The log of the by-name rename follower. Its hook's ambiguity rule (`readVerdict`): another element of the renamed
 * element's scope makes a rename undecidable when it holds the old value at the rename or held it earlier in the
 * transaction, or holds the new value at the rename; the hook reads the whole log up to its update as "earlier" and the
 * state now as "at the rename" (its rename may be the record's second update). The commit's preview reads a state of
 * the transaction from the staged one and the log after it ({@link createStateTimeline}): what a reference named before the
 * transaction against what it names at the end.
 *
 * The records of a tag that held one of the `names` in `attribute` before or after any operation of `operations`, each
 * once (as the operations last staged it).
 */
export function holdersInTransaction(params: {
	operations: readonly Scl.Operation[]
	tagName: string
	attribute: string
	names: readonly string[]
}): AnyRawRecord[] {
	const { operations, tagName, attribute, names } = params
	const holders = new Map<string, AnyRawRecord>()
	for (const operation of operations) {
		for (const record of recordsOfOperation({ operation })) {
			if (record.tagName !== tagName) continue
			const name = attributeValueOf({ record, attribute })
			if (name !== undefined && names.includes(name)) holders.set(record.id, record)
		}
	}
	return [...holders.values()]
}

/**
 * The states of the records a log touches, indexed once: a record's state just after the operation at `at` (`-1`:
 * before the transaction) is as the first operation after it found it; none when it was created after it, or deleted by
 * then; else as it is now (`record`). Each read is a search over that record's own operations.
 */
export function createStateTimeline(params: {
	operations: readonly Scl.Operation[]
}): (read: { at: number; record: AnyRawRecord }) => AnyRawRecord | undefined {
	const { operations } = params
	const touches = new Map<string, number[]>()
	operations.forEach(function index(operation, at) {
		const { id } = operation.status === 'created' ? operation.newRecord : operation.oldRecord
		touches.set(id, [...(touches.get(id) ?? []), at])
	})
	return function stateAt(read) {
		const { at, record } = read
		const indexes = touches.get(record.id) ?? []
		const next = indexes.find((index) => index > at)
		const operation = next === undefined ? undefined : operations[next]
		if (operation) return operation.status === 'created' ? undefined : operation.oldRecord
		const last = indexes.findLast((index) => index <= at)
		return last !== undefined && operations[last]?.status === 'deleted' ? undefined : record
	}
}

/** The value a record holds in an attribute, none when it holds none (no schema value). */
export function attributeValueOf(params: {
	record: AnyRawRecord
	attribute: string
}): string | undefined {
	const { record, attribute } = params
	return readAttribute({ record, name: attribute, defaults: 'none', fullObject: true })?.value
}

/**
 * Every record the transaction's operations hold, by id (the last one staged wins): the way up to the IED of a record
 * whose parents the transaction deleted, which the stored document no longer holds.
 */
export function recordsInTransaction(params: {
	operations: readonly Scl.Operation[]
}): Map<string, AnyRawRecord> {
	const records = new Map<string, AnyRawRecord>()
	for (const operation of params.operations) {
		for (const record of recordsOfOperation({ operation })) records.set(record.id, record)
	}
	return records
}

/** The records an operation holds: the one it staged, and the one it replaced. */
export function recordsOfOperation(params: { operation: Scl.Operation }): AnyRawRecord[] {
	const { operation } = params
	switch (operation.status) {
		case 'created':
			return [operation.newRecord as AnyRawRecord]
		case 'deleted':
			return [operation.oldRecord as AnyRawRecord]
		case 'updated':
			return [operation.oldRecord as AnyRawRecord, operation.newRecord as AnyRawRecord]
	}
}
