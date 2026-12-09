import { readAttribute } from '@/v2019C1/helpers'

import type { Scl } from '@/v2019C1/config'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The one rule of the names-only followers (an access point's, a control block's, a logical device's): another element
 * counts as holding a name when it held it at any point of the transaction, not only in the state the rename reads. The
 * rename hook and the commit's preview (which replays each rename on the final staged state) both judge the ambiguity
 * with it, so they agree whatever the transaction made of the ambiguity afterwards, and an address one rename left on
 * its old name is never taken by a later rename of the same transaction.
 *
 * The records of a tag that held one of the `names` in `attribute` before or after any operation of the transaction,
 * each once (as the transaction last staged it).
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
			const name = readAttribute({ record, name: attribute, defaults: 'none', fullObject: true })
			if (name && names.includes(name.value)) holders.set(record.id, record)
		}
	}
	return [...holders.values()]
}

/**
 * The ids of the records the transaction created after its update of `renamedId` (its last one, or its first with
 * `from: 'first'`): they did not exist when that rename was made, so it left none of them. Nothing when the transaction
 * does not hold the update. A later write to the renamed record (a second rename, a description) moves the last update
 * forward, not the first.
 */
export function createdAfterRename(params: {
	operations: readonly Scl.Operation[]
	renamedId: string
	from?: 'first' | 'last'
}): Set<string> {
	const { operations, renamedId, from = 'last' } = params
	function isRename(params: { operation: Scl.Operation }): boolean {
		const { operation } = params
		return operation.status === 'updated' && operation.newRecord.id === renamedId
	}
	const renamedAt =
		from === 'first'
			? operations.findIndex((operation) => isRename({ operation }))
			: operations.findLastIndex((operation) => isRename({ operation }))
	if (renamedAt < 0) return new Set()
	return new Set(
		operations.slice(renamedAt + 1).flatMap((operation) => {
			return operation.status === 'created' ? [operation.newRecord.id] : []
		}),
	)
}

/**
 * The operations of the transaction before and after its first update of `renamedId`: what the rename's hook saw of the
 * transaction, and what it did not. Everything is before when the transaction holds no update of the record.
 */
export function splitAtRename(params: {
	operations: readonly Scl.Operation[]
	renamedId: string
}): {
	before: readonly Scl.Operation[]
	after: readonly Scl.Operation[]
} {
	const { operations, renamedId } = params
	const renamedAt = operations.findIndex(
		(operation) => operation.status === 'updated' && operation.newRecord.id === renamedId,
	)
	return renamedAt < 0
		? { before: operations, after: [] }
		: { before: operations.slice(0, renamedAt), after: operations.slice(renamedAt + 1) }
}

/**
 * The ids of the records the transaction updated after its first update of `renamedId`, one of the `attributes` of
 * which that update changed: a later rename of the transaction wrote them (an address it followed), they are none the
 * earlier rename left.
 */
export function changedAfterRename(params: {
	operations: readonly Scl.Operation[]
	renamedId: string
	attributes: readonly string[]
}): Set<string> {
	const { operations, renamedId, attributes } = params
	const renamedAt = operations.findIndex(
		(operation) => operation.status === 'updated' && operation.newRecord.id === renamedId,
	)
	if (renamedAt < 0) return new Set()
	function valueOf(params: { record: AnyRawRecord; name: string }): string | undefined {
		return readAttribute({ ...params, defaults: 'none', fullObject: true })?.value
	}
	return new Set(
		operations.slice(renamedAt + 1).flatMap((operation) => {
			if (operation.status !== 'updated') return []
			const { oldRecord, newRecord } = operation
			return attributes.some(
				(name) => valueOf({ record: oldRecord, name }) !== valueOf({ record: newRecord, name }),
			)
				? [newRecord.id]
				: []
		}),
	)
}

/**
 * The values `record` held in `attribute` over the transaction: the one it holds now and the ones its updates changed.
 */
export function valuesHeldInTransaction(params: {
	operations: readonly Scl.Operation[]
	record: AnyRawRecord
	attribute: string
}): Set<string> {
	const { operations, record, attribute } = params
	function valueOf(params: { held: AnyRawRecord }): string | undefined {
		return readAttribute({
			record: params.held,
			name: attribute,
			defaults: 'none',
			fullObject: true,
		})?.value
	}
	const values = new Set<string>()
	for (const held of [
		record,
		...operations.flatMap((operation) =>
			operation.status === 'updated' && operation.newRecord.id === record.id
				? [operation.oldRecord as AnyRawRecord, operation.newRecord as AnyRawRecord]
				: [],
		),
	]) {
		const value = valueOf({ held })
		if (value !== undefined) values.add(value)
	}
	return values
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
