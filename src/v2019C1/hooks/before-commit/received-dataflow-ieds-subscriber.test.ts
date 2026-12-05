import { expectDataflowRefusal, refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowSubscriberSupervisingOther from './fixtures/a-received-dataflow-subscriber-supervising-other.xml?raw'
import aReceivedDataflowSubscriber from './fixtures/a-received-dataflow-subscriber.xml?raw'

import { describe, expect } from 'vitest'

import { unsubscribe } from '@/v2019C1/extensions/dataflow/transaction/unsubscribe'
import { runSclTestCases } from '@/v2019C1/test'

import type {
	RefusedTestCase,
	WriteTestCase,
} from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowSubscriber }

// a-received-dataflow-subscriber.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer" (S its IED, F the other project's). X subscribes to S's gcb-s (supervised by its LGOS1) and to F's gcb-f.
// Ending or moving a subscription of X is a dataflow action of this project when what X reads, before and after, is
// none or one of this project's control blocks.
describe('commit - a subscription of a received dataflow IED ended or moved within this project is written', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"ext-x-f unsubscribed from F (the other project's) → its source cleared, committed": {
			...FIXTURE,
			write: async (tx) => {
				await unsubscribe(tx, { extRefs: [{ tagName: 'ExtRef', id: 'ext-x-f' }] })
			},
			expectedQueries: ['//default:ExtRef[@intAddr="in1"][not(@iedName)]'],
			unexpectedQueries: ['//default:ExtRef[@iedName="F"]'],
		},
		"ext-x-s unsubscribed from S (this project's) → its source and LGOS1's supervision value gone, committed":
			{
				...FIXTURE,
				write: async (tx) => {
					await unsubscribe(tx, { extRefs: [{ tagName: 'ExtRef', id: 'ext-x-s' }] })
				},
				unexpectedQueries: ['//default:ExtRef[@iedName="S"]', '//default:Val[.="SLD0/LLN0.gcb-s"]'],
			},
		"ext-x-f unsubscribed while LGOS1 supervises F's gcb-f (the other project's) → its source and the supervision value cleared, committed":
			{
				// a-received-dataflow-subscriber-supervising-other.xml: the same, LGOS1 naming F's gcb-f
				sourceXml: aReceivedDataflowSubscriberSupervisingOther,
				write: async (tx) => {
					await unsubscribe(tx, { extRefs: [{ tagName: 'ExtRef', id: 'ext-x-f' }] })
				},
				unexpectedQueries: ['//default:ExtRef[@iedName="F"]', '//default:Val[.="FLD0/LLN0.gcb-f"]'],
			},
		"LGOS1 moved to S's gcb-s2, paramRev raised on LGOS1 and on LLN0 → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'Val', id: 'val-x-lgos1' }, { value: 'SLD0/LLN0.gcb-s2' })
				await tx.update({ tagName: 'Val', id: 'val-x-lgos1-param-rev' }, { value: '2' })
				await tx.update({ tagName: 'Val', id: 'val-x-ln0-param-rev' }, { value: '2' })
			},
			expectedQueries: [
				'//default:LN[@lnClass="LGOS"]//default:Val[.="SLD0/LLN0.gcb-s2"]',
				'//default:LN[@lnClass="LGOS"]//default:DAI[@name="paramRev"]/default:Val[.="2"]',
				'//default:LN0//default:DAI[@name="paramRev"]/default:Val[.="2"]',
			],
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

describe('commit - a value, data set or registration container of a received dataflow subscriber past the rule is refused', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		"LGOS1's supervision set to F's gcb-f (the other project's) → refused on the value, its source not this project's":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update({ tagName: 'Val', id: 'val-x-lgos1' }, { value: 'FLD0/LLN0.gcb-f' })
				},
				reason: 'source-of-other-project',
				record: { tagName: 'Val', id: 'val-x-lgos1' },
				expectedQueries: ['//default:Val[.="SLD0/LLN0.gcb-s"]'],
			},
		"LLN0's paramRev raised with no supervision written → refused on the value, not a dataflow action":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update({ tagName: 'Val', id: 'val-x-ln0-param-rev' }, { value: '2' })
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'Val', id: 'val-x-ln0-param-rev' },
				unexpectedQueries: ['//default:Val[.="2"]'],
			},
		'an entry of DS_BIG deleted (4 entries, past maxAttributes 3; S its only client) → refused on the entry, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'FCDA', id: 'fcda-big-a' })
				},
				reason: 'over-capability',
				record: { tagName: 'FCDA', id: 'fcda-big-a' },
				expectedQueries: [
					'//default:DataSet[@name="DS_BIG"]/default:FCDA[@daName="stVal"][@lnClass="LLN0"]',
				],
			},
		"an RptEnabled created in rcb-free with S's ClientLN (a container created is no free instance) → refused on the RptEnabled":
			{
				...FIXTURE,
				write: async (tx) => {
					const enabled = await tx.addChild(
						{ tagName: 'ReportControl', id: 'rcb-free' },
						{ tagName: 'RptEnabled', attributes: { max: '1' } },
					)
					await tx.addChild(enabled, {
						tagName: 'ClientLN',
						attributes: {
							iedName: 'S',
							apRef: 'AP1',
							ldInst: 'LD0',
							prefix: '',
							lnClass: 'IHMI',
							lnInst: '1',
						},
					})
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'RptEnabled' },
				unexpectedQueries: ['//default:RptEnabled'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})
