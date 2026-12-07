import { recordOfOperation } from './operation-record'

import type { DataflowWriteJudge } from './dataflow-writes.types'
import type { FixedIed, FixedIeds } from './fixed-ied-writes.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The operations given that write inside an IED received with the `dataflow` right and are dataflow actions of the
 * importing project, judged within `batch`. A parent's children list gaining or losing children follows those
 * children's own writes: kept when none of them is left out, so no kept list names a child left out.
 */
export async function readKeptDataflowWrites(params: {
	judge: DataflowWriteJudge
	operations: readonly Scl.Operation[]
	batch: readonly Scl.Operation[]
	iedOf: ReadonlyMap<string, FixedIed>
	dataflow: FixedIeds
}): Promise<Set<Scl.Operation>> {
	const { judge, operations, batch, iedOf, dataflow } = params
	const kept = new Set<Scl.Operation>()
	const leftOut = new Set<string>()
	const followers: Scl.Operation[] = []
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		const ied = iedOf.get(record.id)
		if (!ied || !dataflow.has(ied.id)) continue
		if (isChildFollower({ operation })) {
			followers.push(operation)
			continue
		}
		if ((await judge({ operation, ied, batch })) === 'allowed') kept.add(operation)
		else leftOut.add(record.id)
	}
	for (const follower of followers) {
		if (follower.status !== 'updated') continue
		const before = follower.oldRecord.children.map((child) => child.id)
		const after = follower.newRecord.children.map((child) => child.id)
		const changed = [
			...before.filter((id) => !after.includes(id)),
			...after.filter((id) => !before.includes(id)),
		]
		if (changed.every((id) => !leftOut.has(id))) kept.add(follower)
	}
	return kept
}

/**
 * Whether an update only follows a child's own write: the record's attributes, value and parent unchanged, and its
 * children list gaining or losing children, not the same children in another order.
 */
export function isChildFollower(params: { operation: Scl.Operation }): boolean {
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
