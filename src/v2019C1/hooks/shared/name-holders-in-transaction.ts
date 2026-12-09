import { readAttribute } from '@/v2019C1/helpers'

import type { Scl } from '@/v2019C1/config'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The log of the by-name rename follower's ambiguity rule (`readVerdict`): another element of the renamed element's
 * scope makes a rename undecidable when it holds the old value at the rename or held it earlier in the transaction, or
 * holds the new value at the rename. The rename is cut out of the log on two windows ({@link renameWindow}): the rename's
 * hook reads the whole log as "earlier" and the state now as "at the rename" (its rename is the current update, maybe
 * the record's second one); the commit's preview, which replays each rename on the final staged state, cuts the log at
 * the record's first update that changed its name ({@link renameIndexOf}): "earlier" is the log before it, "at the
 * rename" the state then, rebuilt from the operations after it ({@link holdersAtRename}). Both judge the same rule on
 * what the hook saw, so the preview lists what the hook left.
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
			const name = valueOf({ record, name: attribute })
			if (name !== undefined && names.includes(name)) holders.set(record.id, record)
		}
	}
	return [...holders.values()]
}

/**
 * The index of the transaction's first update of `renamedId` changing `attribute`: the rename the preview replays.
 * `undefined` when the transaction holds none.
 */
export function renameIndexOf(params: {
	operations: readonly Scl.Operation[]
	renamedId: string
	attribute: string
}): number | undefined {
	const { operations, renamedId, attribute } = params
	const at = operations.findIndex(
		(operation) =>
			operation.status === 'updated' &&
			operation.newRecord.id === renamedId &&
			valueOf({ record: operation.oldRecord, name: attribute }) !==
				valueOf({ record: operation.newRecord, name: attribute }),
	)
	return at < 0 ? undefined : at
}

/**
 * The operations before and after the rename at `at`: what the rename saw of the transaction, and what came after it.
 * Without an index (the hook, whose rename is the current update), the whole log is before and nothing after.
 */
export function renameWindow(params: {
	operations: readonly Scl.Operation[]
	at: number | undefined
}): {
	before: readonly Scl.Operation[]
	after: readonly Scl.Operation[]
} {
	const { operations, at } = params
	return at === undefined
		? { before: operations, after: [] }
		: { before: operations.slice(0, at), after: operations.slice(at + 1) }
}

/**
 * The records of a tag holding one of the `names` in `attribute` at the rename, rebuilt from the state now (`current`)
 * and the operations after the rename (`after`): a record an operation after it touches is read as that first operation
 * found it (its `oldRecord`; a record created after it did not exist then), any other one as it is now. Given no
 * operations after (the hook), the state now is the state at the rename.
 */
export function holdersAtRename(params: {
	after: readonly Scl.Operation[]
	tagName: string
	attribute: string
	names: readonly string[]
	current: readonly AnyRawRecord[]
}): AnyRawRecord[] {
	const { after, tagName, attribute, names, current } = params
	const atRename = statesAtRename({ after })
	function holds(record: AnyRawRecord | undefined): record is AnyRawRecord {
		if (record?.tagName !== tagName) return false
		const value = valueOf({ record, name: attribute })
		return value !== undefined && names.includes(value)
	}
	return [
		...current.filter((record) => !atRename.has(record.id) && holds(record)),
		...[...atRename.values()].filter(holds),
	]
}

/** The state `record` had at the rename: as the first operation after the rename found it, else as it is now. */
export function stateAtRename<Record extends AnyRawRecord>(params: {
	after: readonly Scl.Operation[]
	record: Record
}): Record | Scl.RawRecord<Scl.ElementsOf> {
	const { after, record } = params
	const touched = after.find(
		(operation) => operation.status !== 'created' && operation.oldRecord.id === record.id,
	)
	return touched && touched.status !== 'created' ? touched.oldRecord : record
}

/** The ids of the records the transaction created after the rename: they did not exist then, so it left none of them. */
export function createdAfterRename(params: { after: readonly Scl.Operation[] }): Set<string> {
	return new Set(
		params.after.flatMap((operation) =>
			operation.status === 'created' ? [operation.newRecord.id] : [],
		),
	)
}

/**
 * The ids of the records the transaction updated after the rename in one of the `attributes`, or in their text with
 * `text`: written after it (a later rename followed them, the caller pointed them elsewhere), they are none it left.
 */
export function changedAfterRename(params: {
	after: readonly Scl.Operation[]
	attributes: readonly string[]
	text: boolean
}): Set<string> {
	const { after, attributes, text } = params
	return new Set(
		after.flatMap((operation) => {
			if (operation.status !== 'updated') return []
			const { oldRecord, newRecord } = operation
			const changed =
				(text && oldRecord.value !== newRecord.value) ||
				attributes.some(
					(name) => valueOf({ record: oldRecord, name }) !== valueOf({ record: newRecord, name }),
				)
			return changed ? [newRecord.id] : []
		}),
	)
}

/** Each record an operation after the rename touches, by id, as the first one found it (none for a created record). */
function statesAtRename(params: {
	after: readonly Scl.Operation[]
}): Map<string, AnyRawRecord | undefined> {
	const atRename = new Map<string, AnyRawRecord | undefined>()
	for (const operation of params.after) {
		const id = operation.status === 'created' ? operation.newRecord.id : operation.oldRecord.id
		if (atRename.has(id)) continue
		atRename.set(id, operation.status === 'created' ? undefined : operation.oldRecord)
	}
	return atRename
}

function valueOf(params: { record: AnyRawRecord; name: string }): string | undefined {
	return readAttribute({ ...params, defaults: 'none', fullObject: true })?.value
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
function recordsOfOperation(params: { operation: Scl.Operation }): AnyRawRecord[] {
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
