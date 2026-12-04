import aFixPublisher from './fixtures/a-fix-publisher-with-free-control-block-instances.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type Write = (tx: Scl.Transaction) => Promise<void>
type TestCase = SclTest.BaseXmlTestCase & { write: Write }

const FIXTURE = { sourceXml: aFixPublisher }

// a-fix-publisher-with-free-control-block-instances.xml: P holds the fix right and belongs to another project. The standard lets an importing project add
// its own IEDs as clients / subscribers to the free control block instances of a fix IED: an IEDName under a GOOSE / SV
// control block, a ClientLN under an existing RptEnabled within its max. Nothing else is written there.
describe('commit - a subscriber registered in a fix IED, in a free control block instance', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'an IEDName S added under the GOOSE control block of the fix P → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'GSEControl', id: 'gcb' },
					{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'S' },
				)
			},
			expectedQueries: ['//default:GSEControl[@name="gcb"]/default:IEDName[.="S"]'],
		},
		'a ClientLN added under the RptEnabled of rcb, max 2 with one client → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'RptEnabled', id: 'rpt-rcb' },
					{
						tagName: 'ClientLN',
						attributes: { iedName: 'S', apRef: 'AP1', ldInst: 'LD0', lnClass: 'IHMI', lnInst: '1' },
					},
				)
			},
			expectedQueries: ['//default:RptEnabled[@max="2"]/default:ClientLN[@iedName="S"]'],
		},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})

// Everything else written in a fix IED stays refused, the registration allowed or not beside it.
describe('commit - what is still refused in a fix IED beside its free control block instances', () => {
	type RefusedCase = TestCase & { record: { tagName: string; id?: string } }

	const testCases: SclTest.TestCases<RefusedCase> = {
		'a ClientLN added under the RptEnabled of rcb-full, max 1 already used → refused on the client':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-full' },
						{
							tagName: 'ClientLN',
							attributes: {
								iedName: 'S',
								apRef: 'AP1',
								ldInst: 'LD0',
								lnClass: 'IHMI',
								lnInst: '1',
							},
						},
					)
				},
				record: { tagName: 'ClientLN' },
				unexpectedQueries: ['//default:ClientLN[@iedName="S"]'],
			},
		'a RptEnabled created under rcb-none → refused on it': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild({ tagName: 'ReportControl', id: 'rcb-none' }, { tagName: 'RptEnabled' })
			},
			record: { tagName: 'RptEnabled' },
			unexpectedQueries: ['//default:ReportControl[@name="rcb-none"]/default:RptEnabled'],
		},
		'an IEDName S added and the confRev of the control block raised → refused on the control block':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'GSEControl', id: 'gcb' },
						{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'S' },
					)
					await tx.update({ tagName: 'GSEControl', id: 'gcb' }, { attributes: { confRev: '2' } })
				},
				record: { tagName: 'GSEControl', id: 'gcb' },
				unexpectedQueries: ['//default:GSEControl[@confRev="2"]'],
			},
		'an entry added to the data set of the fix P → refused on the entry': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'DataSet', id: 'ds1' },
					{
						tagName: 'FCDA',
						attributes: { ldInst: 'LD0', lnClass: 'PTOC', doName: 'Op', fc: 'ST' },
					},
				)
			},
			record: { tagName: 'FCDA' },
			unexpectedQueries: ['//default:DataSet[@name="DS1"]/default:FCDA[2]'],
		},
		'the IEDName T of the control block renamed S → refused on it': {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IEDName', id: 'iedname-t' }, { value: 'S' })
			},
			record: { tagName: 'IEDName', id: 'iedname-t' },
			unexpectedQueries: ['//default:IEDName[.="S"]'],
		},
	}

	runSclTestCases.withExport<RefusedCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused?.key).toBe('IED_FIXED_WRITTEN')
			expect(refused?.record).toMatchObject(testCase.record)
			return { assertOn: 'source' }
		},
	})
})

/** A ClientLN naming the logical node IHMI `lnInst` of S. */
function clientOf(lnInst: string) {
	return { iedName: 'S', apRef: 'AP1', ldInst: 'LD0', lnClass: 'IHMI', lnInst }
}

// P belongs to another project (importer side). What it takes in
// its free control block instances is bounded: the clients by the max of the RptEnabled (1 when absent), a subscriber
// once per control block, and only in a control block the document held already.
describe('commit - the registrations a fix IED of another project takes, within the free instances', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'an IEDName S added under the sampled value control block smv of the fix P → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'SampledValueControl', id: 'smv' },
					{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'S' },
				)
			},
			expectedQueries: ['//default:SampledValueControl[@name="smv"]/default:IEDName[.="S"]'],
		},
		'a ClientLN added under a RptEnabled without max holding no client → committed, the max reads 1':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-default-free' },
						{ tagName: 'ClientLN', attributes: clientOf('1') },
					)
				},
				expectedQueries: [
					'//default:ReportControl[@name="rcb-default-free"]/default:RptEnabled/default:ClientLN[@iedName="S"]',
				],
			},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})

describe('commit - the registrations a fix IED of another project still refuses', () => {
	type RefusedCase = TestCase & { record: { tagName: string } }

	const testCases: SclTest.TestCases<RefusedCase> = {
		'a ClientLN added under a RptEnabled without max already holding one client → refused on the client, the max reads 1':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-default-used' },
						{ tagName: 'ClientLN', attributes: clientOf('1') },
					)
				},
				record: { tagName: 'ClientLN' },
				unexpectedQueries: [
					'//default:ReportControl[@name="rcb-default-used"]//default:ClientLN[2]',
				],
			},
		'two ClientLNs added in one commit under rcb, max 2 holding one client → refused on a client, the count goes past the max':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-rcb' },
						{ tagName: 'ClientLN', attributes: clientOf('1') },
					)
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-rcb' },
						{ tagName: 'ClientLN', attributes: clientOf('2') },
					)
				},
				record: { tagName: 'ClientLN' },
				unexpectedQueries: ['//default:ReportControl[@name="rcb"]//default:ClientLN[2]'],
			},
		'an IEDName T added under gcb, which names T already → refused on the IEDName, a subscriber is named once per control block':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'GSEControl', id: 'gcb' },
						{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'T' },
					)
				},
				record: { tagName: 'IEDName' },
				unexpectedQueries: ['//default:GSEControl[@name="gcb"]/default:IEDName[2]'],
			},
		'a GSEControl created in the fix P with an IEDName S in it, both in one commit → refused, the control block is new':
			{
				...FIXTURE,
				write: async (tx) => {
					const created = await tx.addChild(
						{ tagName: 'LN0', id: 'ln0-p' },
						{
							tagName: 'GSEControl',
							attributes: { name: 'gcb-new', appID: 'gcb-new', confRev: '1' },
						},
					)
					await tx.addChild(
						{ tagName: 'GSEControl', id: created.id },
						{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'S' },
					)
				},
				record: { tagName: 'GSEControl' },
				unexpectedQueries: ['//default:GSEControl[@name="gcb-new"]'],
			},
	}

	runSclTestCases.withExport<RefusedCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused?.key).toBe('IED_FIXED_WRITTEN')
			expect(refused?.record).toMatchObject(testCase.record)
			return { assertOn: 'source' }
		},
	})
})

const CLIENT = { iedName: 'S', apRef: 'AP1', ldInst: 'LD0', lnClass: 'IHMI', lnInst: '1' }

// O1 and O2 of the same fixture were exported by this project (O1 names no owner, the default is the Header id; O2 names it).
// The standard allows no client added to the report control blocks of an IED the project exported with the fix right; a
// subscriber of a GOOSE / SV control block stays allowed.
describe('commit - a fix IED exported by this project takes a subscriber of a GOOSE control block', () => {
	const allowed: SclTest.TestCases<TestCase> = {
		'an IEDName S added under the GOOSE control block of O1, owner left out → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'GSEControl', id: 'gcb-o1' },
					{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'S' },
				)
			},
			expectedQueries: ['//default:GSEControl[@name="gcb-o1"]/default:IEDName[.="S"]'],
		},
	}

	runSclTestCases.withExport<TestCase>({
		testCases: allowed,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})

describe('commit - a fix IED exported by this project refuses a client', () => {
	const refused: SclTest.TestCases<TestCase & { record: { tagName: string } }> = {
		'a ClientLN added under the RptEnabled of O1, owner left out → refused on the client': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'RptEnabled', id: 'rpt-o1' },
					{ tagName: 'ClientLN', attributes: CLIENT },
				)
			},
			record: { tagName: 'ClientLN' },
			unexpectedQueries: ['//default:ReportControl[@name="rcb-o1"]//default:ClientLN'],
		},
		'a ClientLN added under the RptEnabled of O2, owner naming the Header id → refused on the client':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-o2' },
						{ tagName: 'ClientLN', attributes: CLIENT },
					)
				},
				record: { tagName: 'ClientLN' },
				unexpectedQueries: ['//default:ReportControl[@name="rcb-o2"]//default:ClientLN'],
			},
	}

	runSclTestCases.withExport<TestCase & { record: { tagName: string } }>({
		testCases: refused,
		act: async ({ source, testCase }) => {
			const result = await refusalOf({ source, write: testCase.write })
			expect(result?.key).toBe('IED_FIXED_WRITTEN')
			expect(result?.record).toMatchObject(testCase.record)
			return { assertOn: 'source' }
		},
	})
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
