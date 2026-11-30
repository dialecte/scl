import unsubscribeReads2 from '../../extensions/dataflow/transaction/fixtures/unsubscribe/unsubscribe-reads-2.xml?raw'
import unsubscribeReads50 from '../../extensions/dataflow/transaction/fixtures/unsubscribe/unsubscribe-reads-50.xml?raw'
import { subscriptionBookkeeping } from './subscription-bookkeeping'

import { toRawRecord, widen } from '@dialecte/core/helpers'
import { expect } from 'vitest'

import { updatedOperation, withAttributeValues } from '@/v2019C1/hooks/shared'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

runSclTestCases.withoutExport({
	testCases: {
		// Two control blocks, one deleted; the supervision names neither.
		'2 control blocks of 1 ExtRef, one block deleted -> one section read and five query reads': {
			sourceXml: unsubscribeReads2,
		},
		// Ten control blocks and fifty ExtRefs, with an LN-precision registration.
		'10 control blocks of 5 ExtRefs, one block deleted -> the same bounded reads': {
			sourceXml: unsubscribeReads50,
		},
	},
	act: async ({ source }) => {
		const query = source.query
		const record = await query.getRecord({ tagName: 'GSEControl', id: 'g0' })
		expect(record).toBeDefined()
		const counting = countDocumentQueryReads(query)
		const result = await subscriptionBookkeeping({
			plan: {
				query: counting.query,
				operations: [
					{ status: 'deleted', oldRecord: toRawRecord(widen(record!)), newRecord: undefined },
				],
				staged: new Map(),
				state: {},
				collect: false,
			},
			writes: { pending: new Map(), gone: new Set() },
		})

		expect(result.operations).toEqual([])
		expect(counting.calls().filter(({ method }) => method === 'findDescendants')).toHaveLength(1)
		expect(counting.calls().filter(({ method }) => /^(get|find)/.test(method))).toHaveLength(5)
	},
})

runSclTestCases.withoutExport({
	testCases: {
		// Four inputs still use g0 after one of its five inputs is rebound to g1.
		'50 inputs, one rebound -> one section read and five query reads': {
			sourceXml: unsubscribeReads50,
		},
	},
	act: async ({ source }) => {
		const query = source.query
		const record = await query.getRecord({ tagName: 'ExtRef', id: 'ext-0-0' })
		expect(record).toBeDefined()
		const oldRecord = toRawRecord(widen(record!))
		const attributes = withAttributeValues(oldRecord.attributes, [
			{ name: 'srcCBUuid', value: undefined },
			{ name: 'srcCBName', value: 'g1' },
		])
		const operation = updatedOperation(oldRecord, attributes)
		const counting = countDocumentQueryReads(query)
		const result = await subscriptionBookkeeping({
			plan: {
				query: counting.query,
				operations: [operation],
				staged: new Map(),
				state: {},
				collect: false,
			},
			writes: {
				pending: new Map([[oldRecord.id, operation.newRecord!]]),
				gone: new Set(),
			},
		})
		expect(result.operations).toEqual([])
		expect(counting.calls().filter(({ method }) => method === 'findDescendants')).toHaveLength(1)
		expect(counting.calls().filter(({ method }) => /^(get|find)/.test(method))).toHaveLength(5)
	},
})
