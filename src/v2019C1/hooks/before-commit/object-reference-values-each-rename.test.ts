import publisherAndSubscriber from './fixtures/object-reference-values.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

// publisherAndSubscriber: P1 publishes gcb1 and its breaker Q0XCBR1 in LD0 and names CTRL BAY1_CTRL; S1 reads them by
// object reference values (absolute, by ldName, by uuid), names its own LD0 relatively, and holds P1's names in a value
// not imported and in a text; P1 names its own breaker relatively.
describe('object reference values follow a rename of what they name', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		update: { ref: Scl.Ref<Scl.ElementsOf>; attributes: Record<string, string> }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'IED P1 renamed P9 → the object references naming its LD0 follow; by ldName, by uuid, relative, not imported or not of ObjRef type stay':
			{
				sourceXml: publisherAndSubscriber,
				update: { ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P9' } },
				expectedQueries: [
					'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="P9LD0/LLN0.gcb1"]',
					'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"]/default:Val[.="P9LD0/Q0XCBR1.Pos.stVal"]',
					'//default:DOI[@name="InRef2"]/default:DAI/default:Val[.="BAY1_CTRL/CSWI1.Pos"]',
					'//default:DOI[@name="InRef3"]/default:DAI/default:Val[.="#UIDa6000000-0000-4000-8000-000000000001.Pos"]',
					'//default:IED[@name="P9"]//default:DOI[@name="InRef1"]/default:DAI/default:Val[.="@LD0/Q0XCBR1.Pos.stVal"]',
					'//default:DOI[@name="InRef5"]/default:DAI/default:Val[.="P1LD0/Q0XCBR1.Pos"]',
					'//default:DOI[@name="NamPlt"]/default:DAI[@name="d"]/default:Val[.="P1LD0/Q0XCBR1"]',
				],
			},

		'logical device LD0 of P1 renamed LD1 → the values naming it follow, the relative ones of P1 too, S1 naming its own LD0 stays':
			{
				sourceXml: publisherAndSubscriber,
				update: { ref: { tagName: 'LDevice', id: 'ld-p1-ld0' }, attributes: { inst: 'LD1' } },
				expectedQueries: [
					'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="P1LD1/LLN0.gcb1"]',
					'//default:IED[@name="S1"]//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"]/default:Val[.="P1LD1/Q0XCBR1.Pos.stVal"]',
					'//default:IED[@name="P1"]//default:DOI[@name="InRef1"]/default:DAI/default:Val[.="@LD1/Q0XCBR1.Pos.stVal"]',
					'//default:DOI[@name="InRef4"]/default:DAI/default:Val[.="@LD0/LLN0.Beh"]',
				],
			},

		'logical device CTRL of P1 named BAY2_CTRL → the value naming it by its ldName follows': {
			sourceXml: publisherAndSubscriber,
			update: {
				ref: { tagName: 'LDevice', id: 'ld-p1-ctrl' },
				attributes: { ldName: 'BAY2_CTRL' },
			},
			expectedQueries: [
				'//default:DOI[@name="InRef2"]/default:DAI/default:Val[.="BAY2_CTRL/CSWI1.Pos"]',
			],
		},

		'breaker Q0XCBR1 given the prefix Q1 → the values naming it follow, their data path kept': {
			sourceXml: publisherAndSubscriber,
			update: { ref: { tagName: 'LN', id: 'ln-p1-xcbr' }, attributes: { prefix: 'Q1' } },
			expectedQueries: [
				'//default:IED[@name="S1"]//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"]/default:Val[.="P1LD0/Q1XCBR1.Pos.stVal"]',
				'//default:IED[@name="P1"]//default:DOI[@name="InRef1"]/default:DAI/default:Val[.="@LD0/Q1XCBR1.Pos.stVal"]',
				'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="P1LD0/LLN0.gcb1"]',
			],
		},

		'block gcb1 renamed gcb2 → the value naming it follows': {
			sourceXml: publisherAndSubscriber,
			update: { ref: { tagName: 'GSEControl', id: 'gcb-p1' }, attributes: { name: 'gcb2' } },
			expectedQueries: [
				'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="P1LD0/LLN0.gcb2"]',
			],
		},
	}

	async function act({
		source,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		const { ref, attributes } = testCase.update
		await source.transaction(async function rename(tx) {
			await tx.update(ref, { attributes })
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})
