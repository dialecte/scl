import { expectDataflowRefusal, refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIedWithThreeAccessPoints from './fixtures/a-received-dataflow-ied-with-three-access-points.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	RefusedTestCase,
	WriteTestCase,
} from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowIedWithThreeAccessPoints }

const ENTRY = { ldInst: 'LD1', prefix: '', lnClass: 'LLN0', doName: 'Beh', daName: 'q', fc: 'ST' }

// a-received-dataflow-ied-with-three-access-points.xml: X holds the dataflow right and belongs to the project
// "exporter"; this project is "importer". Each access point's Services rule the data sets it holds: AP1 forbids
// changing a data set (modify false) and is full, AP2 has room for one, AP3 names no data set capability.
describe("commit - the data sets of a received dataflow IED stay within their access point's Services", () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		'an entry of DS_A deleted (AP1 forbids changing a data set) → refused on the entry, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'FCDA', id: 'fcda-a' })
				},
				reason: 'over-capability',
				record: { tagName: 'FCDA', id: 'fcda-a' },
				expectedQueries: ['//default:DataSet[@name="DS_A"]/default:FCDA'],
			},
		'an entry added to DS_A (AP1 forbids changing a data set) → refused on the entry, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'DataSet', id: 'ds-a' },
						{ tagName: 'FCDA', attributes: ENTRY },
					)
				},
				reason: 'over-capability',
				record: { tagName: 'FCDA' },
				unexpectedQueries: ['//default:FCDA[@daName="q"]'],
			},
		'a second data set created in AP1 (max 1) → refused on the data set, over the capability': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'LN0', id: 'ln0-ap1' },
					{ tagName: 'DataSet', attributes: { name: 'DS_B' } },
				)
			},
			reason: 'over-capability',
			record: { tagName: 'DataSet' },
			unexpectedQueries: ['//default:DataSet[@name="DS_B"]'],
		},
		'a data set created in AP3 (no data set capability there or on X) → refused on the data set, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'LN0', id: 'ln0-ap3' },
						{ tagName: 'DataSet', attributes: { name: 'DS_C' } },
					)
				},
				reason: 'over-capability',
				record: { tagName: 'DataSet' },
				unexpectedQueries: ['//default:DataSet[@name="DS_C"]'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})

// The same fixture: AP2 counts only its own data sets.
describe('commit - a data set created in an access point with room for it is written', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		'a data set created in AP2 (max 1, none there; DS_A is in AP1) → committed': {
			...FIXTURE,
			write: async (tx) => {
				const dataSet = await tx.addChild(
					{ tagName: 'LN0', id: 'ln0-ap2' },
					{ tagName: 'DataSet', attributes: { name: 'DS_D' } },
				)
				await tx.addChild(dataSet, {
					tagName: 'FCDA',
					attributes: {
						ldInst: 'LD2',
						prefix: '',
						lnClass: 'LLN0',
						doName: 'Beh',
						daName: 'stVal',
						fc: 'ST',
					},
				})
			},
			expectedQueries: ['//default:AccessPoint[@name="AP2"]//default:DataSet[@name="DS_D"]'],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})
