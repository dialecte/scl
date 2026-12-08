import twoSubscribers from './fixtures/subscription-bookkeeping-param-rev-two-subscribers.xml?raw'
import twoSupervisions from './fixtures/subscription-bookkeeping-param-rev-two-supervisions.xml?raw'
import { subscriptionBookkeeping } from './subscription-bookkeeping'

import { toRawRecord, widen } from '@dialecte/core/helpers'
import { expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { CommitStepParams } from './commit-plan.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type DocumentQuery = CommitStepParams['plan']['query']

const READ_METHOD = /^(get|find)/

// The reads the step makes to clear and raise the supervisions of the inputs it is told ended.
async function readsForDeletedInputs(params: {
	query: DocumentQuery
	ids: readonly string[]
}): Promise<{ reads: number; section: number; operations: number }> {
	const { query, ids } = params
	const operations: Scl.Operation[] = []
	for (const id of ids) {
		const record = await query.getRecord({ tagName: 'ExtRef', id })
		expect(record).toBeDefined()
		operations.push({
			status: 'deleted',
			oldRecord: toRawRecord(widen(record!)),
			newRecord: undefined,
		})
	}
	const counting = countDocumentQueryReads(query)
	const result = await subscriptionBookkeeping({
		plan: {
			query: counting.query,
			operations,
			staged: new Map(),
			state: {},
			collect: false,
		},
		writes: { pending: new Map(), gone: new Set() },
	})
	const calls = counting.calls()
	return {
		reads: calls.filter(({ method }) => READ_METHOD.test(method)).length,
		section: calls.filter(({ method }) => method === 'findDescendants').length,
		operations: result.operations.length,
	}
}

type ReadsCase = SclTest.BaseXmlTestCase & {
	/** The inputs ended for the one clearing, then for the many: the reads must not grow with the second. */
	alone: readonly string[]
	together: readonly string[]
}

// The plan of the revisions reads the supervising logical nodes and their name plate types once for the commit.
runSclTestCases.withoutExport<ReadsCase>({
	testCases: {
		// S supervises gcb with LGOS1 and LGOS2 of one logical device.
		'two supervisions of one IED cleared together read as much as one cleared alone': {
			sourceXml: twoSupervisions,
			alone: ['ext-1'],
			together: ['ext-1', 'ext-2'],
		},
		// S and T each supervise gcb with an LGOS1.
		'supervisions of two subscriber IEDs cleared together read as much as one IED': {
			sourceXml: twoSubscribers,
			alone: ['ext-1'],
			together: ['ext-1', 'ext-1-t'],
		},
	},
	act: async ({ source, testCase }) => {
		const alone = await readsForDeletedInputs({ query: source.query, ids: testCase.alone })
		const together = await readsForDeletedInputs({ query: source.query, ids: testCase.together })

		expect(alone.operations).toBeGreaterThan(0)
		expect(together.operations).toBeGreaterThan(alone.operations)
		expect(together.section).toBe(alone.section)
		expect(together.reads).toBe(alone.reads)
	},
})
