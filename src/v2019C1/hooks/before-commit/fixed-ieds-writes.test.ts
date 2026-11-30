import breakerSubscribedByAFullAndAFixIed from '../before-delete/fixtures/breaker-subscribed-by-a-full-and-a-fix-ied.xml?raw'
import objectReferenceValuesReadByAFixIed from './fixtures/object-reference-values-read-by-a-fix-ied.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A write of the transaction, before its commit. */
type Write = (tx: Scl.Transaction) => Promise<void>

// breaker-subscribed-by-a-full-and-a-fix-ied.xml: IED7 publishes its breaker; IED8 (full right) and IED9 (engRight fix,
// another project's) subscribe to it, control it and take their keys from IED7's AP1. IED9 holds AP1 (LD1: LLN0 with
// its inputs, PTRC1) and its key server KDC.
//
// What a transaction writes inside a fix IED, whatever the kind of write, refuses the commit (IED_FIXED_WRITTEN) and
// names the first record written there; nothing is written.
describe('commit - every kind of write inside a fix IED refuses the commit', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: Write
		record: { tagName: string; id: string }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'IED9 set to full, its input described, then set to fix again → refused on the input': {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied9' }, { attributes: { engRight: 'full' } })
				await tx.update({ tagName: 'ExtRef', id: 'ext9' }, { attributes: { desc: 'edited here' } })
				await tx.update({ tagName: 'IED', id: 'ied9' }, { attributes: { engRight: 'fix' } })
			},
			record: { tagName: 'IED', id: 'ied9' },
			unexpectedQueries: ['//default:ExtRef[@desc="edited here"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		const refused = await refusalOf({ source, write: testCase.write })
		expect(refused).toEqual({ key: 'IED_FIXED_WRITTEN', record: testCase.record })
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// object-reference-values-read-by-a-fix-ied.xml: S1 holds the fix right; its GGIO1's InRef1 holds setSrcRef then setSrcCB.
// A reorder among the children of one parent stages that parent only: inside a fix IED it is a write the commit refuses.
describe('commit - a reorder inside a fix IED refuses the commit', () => {
	const testCases: SclTest.TestCases = {
		"the fix S1's setSrcCB placed before its setSrcRef → refused on their data object, the order unchanged":
			{
				sourceXml: objectReferenceValuesReadByAFixIed,
				expectedQueries: ['//default:DOI[@name="InRef1"]/default:DAI[1][@name="setSrcRef"]'],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		const refused = await refusalOf({
			source,
			write: async (tx) => {
				const reference = await tx.getRecord({ tagName: 'Val', id: 'val-s1-xcbr' })
				const block = await tx.getRecord({ tagName: 'Val', id: 'val-s1-gocb' })
				const referenceDai = reference?.parent
				const blockDai = block?.parent
				const holder = referenceDai ? await tx.any.getRecord(referenceDai) : undefined
				if (!referenceDai || !blockDai || !holder) throw new Error('the fixture lost a record')
				await tx.any.move(blockDai, { parent: holder.parent ?? holder, before: referenceDai })
			},
		})
		expect(refused?.key).toBe('IED_FIXED_WRITTEN')
		expect((refused?.record as { tagName?: string } | undefined)?.tagName).toBe('DOI')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// object-reference-values-read-by-a-fix-ied.xml: S1 holds the fix right and reads P1 through object reference values.
// A transaction write inside the fix IED refuses the commit even when a step of the same commit would also write there.
describe('commit - a transaction write and a step write inside a fix IED: the transaction write refuses', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { write: Write }> = {
		"P1 renamed P9 and the fix S1's value written → refused on that value, nothing written": {
			sourceXml: objectReferenceValuesReadByAFixIed,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-p1' }, { attributes: { name: 'P9' } })
				await tx.update({ tagName: 'Val', id: 'val-s1-text' }, { value: 'edited here' })
			},
			expectedQueries: ['//default:IED[@name="P1"]', '//default:Val[.="P1LD0/Q0XCBR1"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase & { write: Write }>): Promise<SclTest.ActResult> {
		const refused = await refusalOf({ source, write: testCase.write })
		expect(refused).toEqual({
			key: 'IED_FIXED_WRITTEN',
			record: { tagName: 'Val', id: 'val-s1-text' },
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The collecting preview lists each record written inside a fix IED once, in the order the transaction wrote them.
describe('tx.cleanUp.commitPrune - collecting, each record written inside a fix IED listed once, in order', () => {
	const testCases: SclTest.TestCases = {
		"the fix IED9's control described twice, then its input deleted → the control, then the input":
			{
				sourceXml: breakerSubscribedByAFullAndAFixIed,
			},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		let listed: string[] = []
		const refused = await refusalOf({
			source,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtCtrl', id: 'ctl9' }, { attributes: { desc: 'first' } })
				await tx.update({ tagName: 'ExtCtrl', id: 'ctl9' }, { attributes: { desc: 'second' } })
				await tx.delete({ tagName: 'ExtRef', id: 'ext9' })
				const preview = await tx.cleanUp.commitPrune({ collect: true })
				listed = preview.refusals.map((refusal) => `${refusal.key} ${describeRecord(refusal.meta)}`)
			},
		})
		expect(listed).toEqual(['IED_FIXED_WRITTEN ExtCtrl ctl9', 'IED_FIXED_WRITTEN ExtRef ext9'])
		expect(refused?.record).toEqual({ tagName: 'ExtCtrl', id: 'ctl9' })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An IED created in the transaction is not guarded, even created with the fix right: it commits with what it holds.
describe('commit - an IED created with the fix right commits with what it holds', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { write: Write }> = {
		'IED10 created fix, an access point added in it → committed': {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				const root = await tx.getRoot()
				const ied = await tx.addChild(
					{ tagName: 'SCL', id: root.id },
					{ tagName: 'IED', attributes: { name: 'IED10', engRight: 'fix' } },
				)
				await tx.addChild(ied, { tagName: 'AccessPoint', attributes: { name: 'AP1' } })
			},
			expectedQueries: [
				'//default:IED[@name="IED10"][@engRight="fix"]/default:AccessPoint[@name="AP1"]',
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase & { write: Write }>): Promise<SclTest.ActResult> {
		await source.transaction(testCase.write)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The refusal of a transaction's commit, as its key and the record it names; none when it commits. */
async function refusalOf(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	write: Write
}): Promise<{ key: string | undefined; record: unknown } | undefined> {
	try {
		await params.source.transaction(params.write)
		return undefined
	} catch (error) {
		const dialecteError = toDialecteError(error)
		const meta = dialecteError?.meta as { record?: unknown } | undefined
		return { key: dialecteError?.key, record: meta?.record }
	}
}

/** `<tag> <id>` of the record a refusal names. */
function describeRecord(meta: unknown): string {
	const { record } = meta as { record: { tagName: string; id: string } }
	return `${record.tagName} ${record.id}`
}
