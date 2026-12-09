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
 * The ids of the records the transaction created after its last update of `renamedId`: they did not exist when that
 * rename was made, so it left none of them (the hook, which runs at the rename, never sees them). Nothing when the
 * transaction does not hold the update.
 */
export function createdAfterRename(params: {
	operations: readonly Scl.Operation[]
	renamedId: string
}): Set<string> {
	const { operations, renamedId } = params
	const renamedAt = operations.findLastIndex(
		(operation) => operation.status === 'updated' && operation.newRecord.id === renamedId,
	)
	if (renamedAt < 0) return new Set()
	return new Set(
		operations.slice(renamedAt + 1).flatMap((operation) => {
			return operation.status === 'created' ? [operation.newRecord.id] : []
		}),
	)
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
