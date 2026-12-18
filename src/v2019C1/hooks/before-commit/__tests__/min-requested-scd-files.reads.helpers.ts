import type { CountedQueryCall } from '@/v2019C1/test/count-query-reads.types'

/** The reads of one element, one subtree or one batch, each counted: what a commit may not repeat per write. */
export const STAMP_READS = [
	'findAncestors',
	'findAncestorsOfEach',
	'getRecord',
	'getRecords',
	'getChildren',
	'getChild',
	'findByAttributes',
] as const

/** How many times each read of {@link STAMP_READS} was called, and how many times the Header was read. */
export function readsOf({ calls }: { calls: readonly CountedQueryCall[] }): Record<string, number> {
	const counts: Record<string, number> = {}
	for (const method of STAMP_READS) {
		counts[method] = calls.filter((call) => call.method === method).length
	}
	counts.header = calls.filter(
		(call) => call.method === 'getRecordsByTagName' && call.args[0] === 'Header',
	).length
	return counts
}

/** The total of the counted reads, the Header included. */
export function totalReads({ counts }: { counts: Record<string, number> }): number {
	return Object.values(counts).reduce((sum, count) => sum + count, 0)
}
