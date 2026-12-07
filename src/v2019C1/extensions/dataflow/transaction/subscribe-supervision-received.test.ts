import receivedDataflowIed from './fixtures/subscribe/subscribe-supervision-received-dataflow-ied.xml?raw'
import { subscribe } from './subscribe'

import { describe, expect } from 'vitest'

import { refusalOf } from '@/v2019C1/hooks/before-commit/__tests__/received-dataflow-ieds-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from '@/v2019C1/hooks/before-commit/__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

/**
 * A received dataflow IED (X, engRight dataflow, another project's) subscribes to a control block of this project's IED:
 * the supervision value and the paramRev it raises are the writes of a dataflow action, the commit takes them.
 */
describe('subscribe - in an IED received with the dataflow right, from a publisher of this project', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		// subscribe-supervision-received-dataflow-ied.xml: X's LGOS1 holds no setSrcRef value, S (this project's) publishes gcb-s
		"ext-x-new of X subscribed to S's gcb-s → LGOS1's supervision value written, paramRev raised on LGOS1 and on LLN0, committed":
			{
				sourceXml: receivedDataflowIed,
				write: async (tx) => {
					await subscribe(tx, {
						extRef: { tagName: 'ExtRef', id: 'ext-x-new' },
						controlBlock: { tagName: 'GSEControl', id: 'gcb-s' },
						withCompanions: false,
					})
				},
				expectedQueries: [
					'//default:LN[@lnClass="LGOS"]//default:DAI[@name="setSrcRef"]/default:Val[.="SLD0/LLN0.gcb-s"]',
					'//default:LN[@lnClass="LGOS"]//default:DAI[@name="paramRev"]/default:Val[.="10001"]',
					'//default:LN0//default:DAI[@name="paramRev"]/default:Val[.="10001"]',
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
