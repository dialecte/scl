import { planCommit } from './before-commit'
import subscriberWithLabel from './fixtures/a-publisher-and-a-subscriber-holding-a-label-listing-no-scd.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// The last Label of SUB1 is deleted beside a write that stamps SUB1: the commit prunes the emptied Labels, and the stamp
// writes the IED as the earlier steps left it, with no Labels named among its children.
describe('planCommit - a container pruned by an earlier step is not put back by the stamp', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { children: string[] }> = {
		'the last Label of SUB1 and the logical node PTOC1 of P1 deleted: the IED written by the stamp names its access point and its list only':
			{
				sourceXml: subscriberWithLabel,
				children: ['AccessPoint', 'MinRequestedSCDFiles'],
			},
	}

	async function act({
		source,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase & { children: string[] }>): Promise<void> {
		const written = await source.transaction(async function planDeletes(tx) {
			await tx.delete({ tagName: 'Label', id: 'sub1-label' })
			await tx.delete({ tagName: 'LN', id: 'p1-ptoc1' })
			const plan = await planCommit({ operations: tx.getStagedOperations(), query: tx })
			return (plan.stagedBy.get('minRequestedScdFiles') ?? []).flatMap((operation) =>
				operation.status === 'updated' && operation.newRecord.id === 'sub1'
					? [operation.newRecord.children.map((child) => child.tagName).sort()]
					: [],
			)
		})
		expect(written).toEqual([testCase.children])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
