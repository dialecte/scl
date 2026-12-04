import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

// dialecte-allow shared-export-changed: moved here from the lifecycle extension and batched (one read for all the records); the order it returns is the same
/**
 * The records in document order: each placed by its index among its parent's children at every level, the ancestors
 * of all read at once (one read, whatever the number of records).
 */
export async function sortInDocumentOrder(
	query: Core.Query<Config>,
	params: { records: readonly AnyTrackedRecord[] },
): Promise<AnyTrackedRecord[]> {
	const { records } = params
	const ancestorsOfEach = await query.findAncestorsOfEach(
		records as Scl.TrackedRecord<Scl.ElementsOf>[],
		// the child positions are read level by level: a Private keeps its level
		{ order: 'top-down', unwrap: [] },
	)
	const positioned = records.map(function positionOf(record, index) {
		const chain = [...(ancestorsOfEach[index] as AnyTrackedRecord[]), record]
		const position = chain
			.slice(1)
			.map((step, level) => chain[level].children.findIndex((child) => child.id === step.id))
		return { record, position }
	})
	return positioned
		.sort((first, second) => comparePositions({ first: first.position, second: second.position }))
		.map((entry) => entry.record)
}

function comparePositions(params: { first: readonly number[]; second: readonly number[] }): number {
	const { first, second } = params
	for (let level = 0; level < Math.min(first.length, second.length); level++) {
		if (first[level] !== second[level]) return first[level] - second[level]
	}
	return first.length - second.length
}
