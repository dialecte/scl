import { refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowIed }

const FCDA_BEH = {
	ldInst: 'LD0',
	prefix: '',
	lnClass: 'PTOC',
	lnInst: '1',
	doName: 'Beh',
	daName: 'stVal',
	fc: 'ST',
}

const SOURCE_S = {
	iedName: 'S',
	ldInst: 'LD0',
	prefix: '',
	lnClass: 'IHMI',
	lnInst: '1',
	doName: 'Beh',
	daName: 'stVal',
}

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". What the standard lets the importing project do on such an IED commits.
describe('commit - the dataflow actions of the importing project on a received dataflow IED are written', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		'Y (this project) registered under gcb-mixed → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'GSEControl', id: 'gcb-mixed' },
					{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'Y' },
				)
			},
			expectedQueries: ['//default:GSEControl[@name="gcb-mixed"]/default:IEDName[.="Y"]'],
		},
		'S added as a client of rcb-ghost, 2 within RptEnabled max 2 → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'RptEnabled', id: 'rpt-ghost' },
					{
						tagName: 'ClientLN',
						attributes: {
							iedName: 'S',
							apRef: 'AP1',
							ldInst: 'LD0',
							prefix: '',
							lnClass: 'IHMI',
							lnInst: '1',
						},
					},
				)
			},
			expectedQueries: ['//default:RptEnabled/default:ClientLN[@iedName="S"]'],
		},
		"S's registration removed from gcb-own (S is this project's) → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'IEDName', id: 'iedname-own-s' })
			},
			unexpectedQueries: ['//default:GSEControl[@name="gcb-own"]/default:IEDName'],
		},
		'a data set with an entry and a GOOSE control block sending it created, within the capabilities → committed':
			{
				...FIXTURE,
				write: async (tx) => {
					const dataSet = await tx.addChild(
						{ tagName: 'LN0', id: 'ln0-x' },
						{ tagName: 'DataSet', attributes: { name: 'DS_NEW' } },
					)
					await tx.addChild(dataSet, { tagName: 'FCDA', attributes: FCDA_BEH })
					await tx.addChild(
						{ tagName: 'LN0', id: 'ln0-x' },
						{
							tagName: 'GSEControl',
							attributes: { name: 'gcb-new', appID: 'gcb-new', confRev: '1', datSet: 'DS_NEW' },
						},
					)
				},
				expectedQueries: [
					'//default:DataSet[@name="DS_NEW"]/default:FCDA[@doName="Beh"]',
					'//default:GSEControl[@name="gcb-new"][@datSet="DS_NEW"]',
				],
			},
		'an entry added to DS_MIXED, shared with F of the other project, gcb-mixed confRev raised → committed':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'DataSet', id: 'ds-mixed' },
						{ tagName: 'FCDA', attributes: FCDA_BEH },
					)
					await tx.update(
						{ tagName: 'GSEControl', id: 'gcb-mixed' },
						{ attributes: { confRev: '2' } },
					)
				},
				expectedQueries: [
					'//default:DataSet[@name="DS_MIXED"]/default:FCDA[@doName="Beh"]',
					'//default:GSEControl[@name="gcb-mixed"][@confRev="2"]',
				],
			},
		'an entry added to DS_GHOST, its client Z not in the document → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'DataSet', id: 'ds-ghost' },
					{ tagName: 'FCDA', attributes: FCDA_BEH },
				)
			},
			expectedQueries: ['//default:DataSet[@name="DS_GHOST"]/default:FCDA[@doName="Beh"]'],
		},
		"an entry of DS_OWN deleted (S, its only client, is this project's), gcb-own confRev raised → committed":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'FCDA', id: 'fcda-own-a' })
					await tx.update(
						{ tagName: 'GSEControl', id: 'gcb-own' },
						{ attributes: { confRev: '2' } },
					)
				},
				expectedQueries: ['//default:GSEControl[@name="gcb-own"][@confRev="2"]'],
				unexpectedQueries: ['//default:DataSet[@name="DS_OWN"]/default:FCDA[@doName="Op"]'],
			},
		"DS_OWN's entries reordered → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.any.move(
					{ tagName: 'FCDA', id: 'fcda-own-b' },
					{
						parent: { tagName: 'DataSet', id: 'ds-own' },
						before: { tagName: 'FCDA', id: 'fcda-own-a' },
					},
				)
			},
			expectedQueries: ['//default:DataSet[@name="DS_OWN"]/default:FCDA[1][@doName="Str"]'],
		},
		'DS_FREE deleted (no control block sends it, no client) → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'DataSet', id: 'ds-free' })
			},
			unexpectedQueries: ['//default:DataSet[@name="DS_FREE"]'],
		},
		"an input from S added to X's PTOC1 → committed": {
			...FIXTURE,
			write: async (tx) => {
				const inputs = await tx.addChild({ tagName: 'LN', id: 'ln-x-ptoc' }, { tagName: 'Inputs' })
				await tx.addChild(inputs, {
					tagName: 'ExtRef',
					attributes: { ...SOURCE_S, intAddr: 'in5' },
				})
			},
			expectedQueries: [
				'//default:LN[@lnClass="PTOC"]/default:Inputs/default:ExtRef[@iedName="S"]',
			],
		},
		'the template ext-in1 bound to S → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtRef', id: 'ext-in1' }, { attributes: SOURCE_S })
			},
			expectedQueries: ['//default:ExtRef[@intAddr="in1"][@iedName="S"][@desc="first input"]'],
		},
		'the input ext-s deleted → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'ExtRef', id: 'ext-s' })
			},
			unexpectedQueries: ['//default:IED[@name="X"]//default:ExtRef[@intAddr="in0"]'],
		},
		"S renamed S2 → X's input and registrations naming S follow": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-s' }, { attributes: { name: 'S2' } })
			},
			expectedQueries: [
				'//default:ExtRef[@intAddr="in0"][@iedName="S2"]',
				'//default:GSEControl[@name="gcb-own"]/default:IEDName[.="S2"]',
			],
		},
		'X deleted whole → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'IED', id: 'ied-x' })
			},
			unexpectedQueries: ['//default:IED[@name="X"]'],
		},
		"X's right set to full and its value changed → committed (the right transfer)": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-x' }, { attributes: { engRight: 'full' } })
				await tx.update({ tagName: 'Val', id: 'val-x-beh' }, { value: '2' })
			},
			expectedQueries: ['//default:Val[.="2"]'],
		},
		"DS_Y of Y (dataflow, no owner: this project's own) deleted → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'DataSet', id: 'ds-y' })
			},
			unexpectedQueries: ['//default:DataSet[@name="DS_Y"]'],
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
