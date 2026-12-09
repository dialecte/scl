import { copyTarget } from './copy-helpers'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { CopyCase } from './copy-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type { CountedQueryCall } from '@/v2019C1/test/count-query-reads.types'

/** Every read a report of a copy inside its document makes, on the source and on the target, as one counted query. */
export async function readsOfCopyReport(params: {
	source: Scl.Document
	copy: CopyCase
}): Promise<CountedQueryCall[]> {
	const { source, copy } = params
	const reads = countDocumentQueryReads(source.query)
	await report(reads.query, copyTarget({ sourceQuery: reads.query, copy }))
	return reads.calls()
}

/** Every read the apply of a copy inside its document makes, the report it applies made beforehand and left uncounted. */
// dialecte-allow duplicate-read: it counts the reads of the apply the helper runs
export async function readsOfCopyApply(params: {
	source: Scl.Document
	copy: CopyCase
}): Promise<CountedQueryCall[]> {
	const { source, copy } = params
	const copyReport = await report(source.query, copyTarget({ sourceQuery: source.query, copy }))
	let calls: CountedQueryCall[] = []
	await source.transaction(async function applyCounted(tx) {
		const reads = countDocumentQueryReads(tx)
		await apply(reads.query, {
			...copyTarget({ sourceQuery: reads.query, copy }),
			report: copyReport,
		})
		calls = reads.calls()
	})
	return calls
}

/** How many times each tag was read for the whole project, by `getRecordsByTagName`. */
export function tagReads(params: {
	calls: readonly CountedQueryCall[]
	tags: readonly string[]
}): string[] {
	const { calls, tags } = params
	const read = calls
		.filter((call) => call.method === 'getRecordsByTagName')
		.map((call) => String(call.args[0]))
	return tags.map((tag) => `${tag} ${read.filter((candidate) => candidate === tag).length}`)
}

/** How many reads of a whole subtree (a tree, or the descendants) were made of the element of a record id. */
export function subtreeReads(params: { calls: readonly CountedQueryCall[]; id: string }): number {
	const { calls, id } = params
	return calls.filter(
		(call) =>
			/^(getTree|findDescendants)/.test(call.method) && namesRecord({ argument: call.args[0], id }),
	).length
}

function namesRecord(params: { argument: unknown; id: string }): boolean {
	const { argument, id } = params
	return typeof argument === 'object' && argument !== null && 'id' in argument && argument.id === id
}
