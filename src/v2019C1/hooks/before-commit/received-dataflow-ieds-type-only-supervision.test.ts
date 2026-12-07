import { refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIedWithATypeOnlyNamePlate from './fixtures/a-received-dataflow-ied-with-a-type-only-name-plate.xml?raw'
import aReceivedDataflowIedWithATypeOnlySupervisionReference from './fixtures/a-received-dataflow-ied-with-a-type-only-supervision-reference.xml?raw'

import { describe, expect } from 'vitest'

import { subscribe } from '@/v2019C1/extensions/dataflow/transaction/subscribe'
import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

async function subscribeToGcbS(tx: Parameters<WriteTestCase['write']>[0]): Promise<void> {
	await subscribe(tx, {
		extRef: { tagName: 'ExtRef', id: 'ext-x-new' },
		controlBlock: { tagName: 'GSEControl', id: 'gcb-s' },
		withCompanions: false,
	})
}

// X (engRight dataflow, "exporter"'s) is received by this project ("importer"); S is this project's. What X's type
// already defines, a supervision's data object and a name plate's revision, is instantiated by the subscribe: the
// DOI, DAI and Val it creates there are the dataflow action's writes, the commit takes them.
describe('commit - the instances of what the type of a received dataflow IED defines, written by a subscribe, are committed', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"LGOS1 holds no GoCBRef, its type has it → subscribed to S's gcb-s, the GoCBRef and its setSrcRef created with the value, committed":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlySupervisionReference,
				write: subscribeToGcbS,
				expectedQueries: [
					'//default:LN[@lnClass="LGOS"]/default:DOI[@name="GoCBRef"]/default:DAI[@name="setSrcRef"]/default:Val[.="SLD0/LLN0.gcb-s"]',
					'//default:LN[@lnClass="LGOS"]//default:DAI[@name="paramRev"]/default:Val[.="10001"]',
					'//default:LN0//default:DAI[@name="paramRev"]/default:Val[.="10001"]',
				],
			},
		'LGOS1 and LLN0 hold no name plate, their type gives paramRev 5 → subscribed, the name plates created raised by 10000, committed':
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: subscribeToGcbS,
				expectedQueries: [
					'//default:LN[@lnClass="LGOS"]//default:DAI[@name="setSrcRef"]/default:Val[.="SLD0/LLN0.gcb-s"]',
					'//default:LN[@lnClass="LGOS"]/default:DOI[@name="NamPlt"]//default:Val[.="10005"]',
					'//default:LN0/default:DOI[@name="NamPlt"]//default:Val[.="10005"]',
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
