import { expectDataflowRefusal } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RefusedTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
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

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". The importing project may write there only what the standard lists for it. A data set, entry, control
// block or client past the IED's capabilities refuses the commit.
describe('commit - an addition past the capabilities of a received dataflow IED is refused', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		'two data sets created, 8 past ConfDataSet max 7 → refused on a data set, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					for (const name of ['DS_NEW1', 'DS_NEW2']) {
						await tx.addChild(
							{ tagName: 'LN0', id: 'ln0-x' },
							{ tagName: 'DataSet', attributes: { name } },
						)
					}
				},
				reason: 'over-capability',
				record: { tagName: 'DataSet' },
				unexpectedQueries: ['//default:DataSet[@name="DS_NEW1"]'],
			},
		'a report control block created, 4 instances past ConfReportControl max 3 → refused on it, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					const report = await tx.addChild(
						{ tagName: 'LN0', id: 'ln0-x' },
						{
							tagName: 'ReportControl',
							attributes: { name: 'rcb-new', rptID: 'rcb-new', confRev: '1', datSet: 'DS_FREE' },
						},
					)
					await tx.addChild(report, { tagName: 'OptFields' })
				},
				reason: 'over-capability',
				record: { tagName: 'ReportControl' },
				unexpectedQueries: ['//default:ReportControl[@name="rcb-new"]'],
			},
		'two entries added to DS_OWN, 4 past maxAttributes 3 → refused on an entry, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'DataSet', id: 'ds-own' },
						{ tagName: 'FCDA', attributes: FCDA_BEH },
					)
					await tx.addChild(
						{ tagName: 'DataSet', id: 'ds-own' },
						{ tagName: 'FCDA', attributes: { ...FCDA_BEH, daName: 'q' } },
					)
				},
				reason: 'over-capability',
				record: { tagName: 'FCDA' },
				unexpectedQueries: ['//default:DataSet[@name="DS_OWN"]/default:FCDA[@doName="Beh"]'],
			},
		'two GOOSE control blocks created, 5 past GOOSE max 4 → refused on a control block, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					for (const name of ['gcb-new1', 'gcb-new2']) {
						await tx.addChild(
							{ tagName: 'LN0', id: 'ln0-x' },
							{
								tagName: 'GSEControl',
								attributes: { name, appID: name, confRev: '1', datSet: 'DS_FREE' },
							},
						)
					}
				},
				reason: 'over-capability',
				record: { tagName: 'GSEControl' },
				unexpectedQueries: ['//default:GSEControl[@name="gcb-new1"]'],
			},
		'a sampled value control block created, X has no SMVsc → refused on it, over the capability': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'LN0', id: 'ln0-x' },
					{
						tagName: 'SampledValueControl',
						attributes: {
							name: 'svc-new',
							smvID: 'svc-new',
							smpRate: '80',
							nofASDU: '1',
							confRev: '1',
							datSet: 'DS_FREE',
						},
					},
				)
			},
			reason: 'over-capability',
			record: { tagName: 'SampledValueControl' },
			unexpectedQueries: ['//default:SampledValueControl'],
		},
		'a log control block created, X has no ConfLogControl → refused on it, over the capability': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'LN0', id: 'ln0-x' },
					{
						tagName: 'LogControl',
						attributes: { name: 'lc-new', datSet: 'DS_FREE', logName: 'log-x' },
					},
				)
			},
			reason: 'over-capability',
			record: { tagName: 'LogControl' },
			unexpectedQueries: ['//default:LogControl[@name="lc-new"]'],
		},
		'Y added as a second client of rcb-own, past RptEnabled max 1 → refused on the client, over the capability':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'RptEnabled', id: 'rpt-own' },
						{
							tagName: 'ClientLN',
							attributes: {
								iedName: 'Y',
								apRef: 'AP1',
								ldInst: 'LD0',
								prefix: '',
								lnClass: 'PTOC',
								lnInst: '1',
							},
						},
					)
				},
				reason: 'over-capability',
				record: { tagName: 'ClientLN' },
				unexpectedQueries: ['//default:ClientLN[@iedName="Y"]'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})
