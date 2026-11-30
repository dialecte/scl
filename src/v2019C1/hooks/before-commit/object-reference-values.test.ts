import { planCommit } from './before-commit'
import publisherAndSubscriber from './fixtures/object-reference-values-several-renames.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

// publisherAndSubscriber: S1 reads P1's breaker Q0XCBR1 and block gcb1 by absolute values, P1 its own breaker by a
// relative one; S1 names P1's CTRL (ldName BAY1_CTRL) both by its ldName and by P1's name and its inst (P1CTRL), and
// CTRL's report block rcb1 by the ldName; S1 also names gcb1 by a data attribute not imported by its type, by one its
// DAI imports, and the breaker from below a structure; S1 names Q0XCBR10 and gcb10 too, P1 names S1's LD0.
describe('the commit moves the object reference values once for every rename of the transaction', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		updates: { ref: Scl.Ref<Scl.ElementsOf>; attributes: Record<string, string | undefined> }[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'IED P1, breaker prefix and block renamed in one transaction → each value names the new IED and the new element':
			{
				sourceXml: publisherAndSubscriber,
				updates: [
					{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P9' } },
					{ ref: { tagName: 'LN', id: 'ln-p1-xcbr' }, attributes: { prefix: 'Q1' } },
					{ ref: { tagName: 'GSEControl', id: 'gcb-p1' }, attributes: { name: 'gcb2' } },
				],
				expectedQueries: [
					'//default:IED[@name="S1"]//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"]/default:Val[.="P9LD0/Q1XCBR1.Pos.stVal"]',
					'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="P9LD0/LLN0.gcb2"]',
					'//default:IED[@name="P9"]//default:DOI[@name="InRef1"]/default:DAI/default:Val[.="@LD0/Q1XCBR1.Pos.stVal"]',
				],
			},

		'IED P1 renamed P9 → the value naming CTRL by P1 and its inst follows, the one naming it by its ldName stays':
			{
				sourceXml: publisherAndSubscriber,
				updates: [{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P9' } }],
				expectedQueries: [
					'//default:DOI[@name="InRef6"]/default:DAI/default:Val[.="P9CTRL/CSWI1.Pos"]',
					'//default:DOI[@name="InRef2"]/default:DAI/default:Val[.="BAY1_CTRL/CSWI1.Pos"]',
				],
			},

		'report block rcb1 of CTRL renamed rcb2 → the value naming it by the ldName of CTRL follows': {
			sourceXml: publisherAndSubscriber,
			updates: [{ ref: { tagName: 'ReportControl', id: 'rcb-p1' }, attributes: { name: 'rcb2' } }],
			expectedQueries: [
				'//default:DOI[@name="InRef7"]/default:DAI/default:Val[.="BAY1_CTRL/LLN0.rcb2"]',
			],
		},

		'IED P1 renamed P9 → a value its type does not import stays, one its DAI imports follows': {
			sourceXml: publisherAndSubscriber,
			updates: [{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P9' } }],
			expectedQueries: [
				'//default:DOI[@name="InRef8"]/default:DAI/default:Val[.="P1LD0/LLN0.gcb1"]',
				'//default:DOI[@name="InRef9"]/default:DAI/default:Val[.="P9LD0/LLN0.gcb1"]',
			],
		},

		'IED P1 renamed P9 → the value below a structure, of an ObjRef member, follows': {
			sourceXml: publisherAndSubscriber,
			updates: [{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P9' } }],
			expectedQueries: [
				'//default:DOI[@name="InRef10"]/default:SDI[@name="src"]/default:DAI[@name="ref"]/default:Val[.="P9LD0/Q0XCBR1.Pos"]',
			],
		},

		'logical device LD0 of P1 given the ldName BAY1_PROT → the values naming it by P1 and its inst take the ldName, the relative one stays':
			{
				sourceXml: publisherAndSubscriber,
				updates: [
					{ ref: { tagName: 'LDevice', id: 'ld-p1-ld0' }, attributes: { ldName: 'BAY1_PROT' } },
				],
				expectedQueries: [
					'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="BAY1_PROT/LLN0.gcb1"]',
					'//default:IED[@name="P1"]//default:DOI[@name="InRef1"]/default:DAI/default:Val[.="@LD0/Q0XCBR1.Pos.stVal"]',
				],
			},

		'IEDs P1 and S1 swap their names in one transaction → the values naming P1 name S1, held by the IED now named P1':
			{
				sourceXml: publisherAndSubscriber,
				updates: [
					{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'X1' } },
					{ ref: { tagName: 'IED', id: 'ied-s1' }, attributes: { name: 'P1' } },
					{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'S1' } },
				],
				expectedQueries: [
					'//default:IED[@name="P1"]//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="S1LD0/LLN0.gcb1"]',
					'//default:IED[@name="P1"]//default:DOI[@name="InRef4"]/default:DAI/default:Val[.="@LD0/LLN0.Beh"]',
				],
			},

		'IED S1 renamed T1, then P1 renamed S1 → the values naming S1 name T1, those naming P1 name S1':
			{
				sourceXml: publisherAndSubscriber,
				updates: [
					{ ref: { tagName: 'IED', id: 'ied-s1' }, attributes: { name: 'T1' } },
					{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'S1' } },
				],
				expectedQueries: [
					'//default:IED[@name="S1"]//default:DOI[@name="InRef2"]/default:DAI/default:Val[.="T1LD0/LLN0.Beh"]',
					'//default:IED[@name="T1"]//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="S1LD0/LLN0.gcb1"]',
				],
			},

		'logical device CTRL of P1 losing its ldName → the value naming it by BAY1_CTRL names it by P1 and its inst':
			{
				sourceXml: publisherAndSubscriber,
				updates: [
					{ ref: { tagName: 'LDevice', id: 'ld-p1-ctrl' }, attributes: { ldName: undefined } },
				],
				expectedQueries: [
					'//default:DOI[@name="InRef2"]/default:DAI/default:Val[.="P1CTRL/CSWI1.Pos"]',
				],
			},

		'breaker Q0XCBR1 given the prefix Q1 → the value naming it follows, the one naming Q0XCBR10 stays':
			{
				sourceXml: publisherAndSubscriber,
				updates: [{ ref: { tagName: 'LN', id: 'ln-p1-xcbr' }, attributes: { prefix: 'Q1' } }],
				expectedQueries: [
					'//default:IED[@name="S1"]//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"]/default:Val[.="P1LD0/Q1XCBR1.Pos.stVal"]',
					'//default:DOI[@name="InRef11"]/default:DAI[@name="setSrcRef"]/default:Val[.="P1LD0/Q0XCBR10.Pos"]',
				],
			},

		'block gcb1 renamed gcb2 → the value naming it follows, the one naming gcb10 stays': {
			sourceXml: publisherAndSubscriber,
			updates: [{ ref: { tagName: 'GSEControl', id: 'gcb-p1' }, attributes: { name: 'gcb2' } }],
			expectedQueries: [
				'//default:DOI[@name="InRef1"]/default:DAI[@name="setSrcCB"]/default:Val[.="P1LD0/LLN0.gcb2"]',
				'//default:DOI[@name="InRef11"]/default:DAI[@name="setSrcCB"]/default:Val[.="P1LD0/LLN0.gcb10"]',
			],
		},
	}

	async function act({
		source,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(async function renameAll(tx) {
			for (const { ref, attributes } of testCase.updates) await tx.update(ref, { attributes })
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})

// The commit writes a value only when a name it gives an element moved: a rename undone in the same transaction and an
// update of an attribute naming nothing stage no value.
describe('the commit writes no object reference value when no name moved', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		updates: { ref: Scl.Ref<Scl.ElementsOf>; attributes: Record<string, string> }[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'IED P1 renamed P9, then P1 again → no value staged': {
			sourceXml: publisherAndSubscriber,
			updates: [
				{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P9' } },
				{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { name: 'P1' } },
			],
		},
		'IED P1 given a description → no value staged': {
			sourceXml: publisherAndSubscriber,
			updates: [{ ref: { tagName: 'IED', id: 'ied-p1' }, attributes: { desc: 'publisher' } }],
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		let staged: number | undefined
		const prepared = await source.prepare(async function updateThenPlan(tx) {
			for (const { ref, attributes } of testCase.updates) await tx.update(ref, { attributes })
			const planned = await planCommit({ operations: tx.getStagedOperations(), query: tx })
			staged = planned.stagedBy.get('objectReferenceValues')?.length
		})
		prepared.discard()
		expect(staged).toBe(0)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
