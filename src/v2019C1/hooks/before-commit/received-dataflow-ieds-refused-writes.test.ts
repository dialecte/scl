import { expectDataflowRefusal } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIedWithATypeOnlyNamePlate from './fixtures/a-received-dataflow-ied-with-a-type-only-name-plate.xml?raw'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	RefusedTestCase,
	WriteTestCase,
} from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowIed }

/**
 * LGOS1's supervision written, then its NamPlt created with a paramRev: the revision's attributes and value, and an
 * element beside the revision, as given.
 */
async function writeSupervisionAndNamePlate(
	tx: Parameters<WriteTestCase['write']>[0],
	params: { revisionAttributes?: Record<string, string>; revision: string; beside?: string },
): Promise<void> {
	await tx.addChild(
		{ tagName: 'DAI', id: 'dai-x-lgos1' },
		{ tagName: 'Val', attributes: {}, value: 'SLD0/LLN0.gcb-s' },
	)
	const plate = await tx.addChild(
		{ tagName: 'LN', id: 'ln-x-lgos1' },
		{ tagName: 'DOI', attributes: { name: 'NamPlt' } },
	)
	const revision = await tx.addChild(plate, {
		tagName: 'DAI',
		attributes: { name: 'paramRev', ...params.revisionAttributes },
	})
	await tx.addChild(revision, { tagName: 'Val', attributes: {}, value: params.revision })
	if (params.beside)
		await tx.addChild(plate, { tagName: params.beside as 'SDI', attributes: { name: 'extra' } })
}

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". The importing project may write there only what the standard lists for it. A write the standard does not
// list for it refuses the commit (IED_DATAFLOW_WRITTEN), naming the record.
describe('commit - a write in a received dataflow IED that the standard does not list is refused', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		"X's PTOC1 Beh.stVal value changed → refused on the value, not a dataflow action": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'Val', id: 'val-x-beh' }, { value: '2' })
			},
			reason: 'not-a-dataflow-action',
			record: { tagName: 'Val', id: 'val-x-beh' },
			unexpectedQueries: ['//default:Val[.="2"]'],
		},
		"gcb-own's appID changed → refused on the control block, not a dataflow action": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'GSEControl', id: 'gcb-own' },
					{ attributes: { appID: 'moved' } },
				)
			},
			reason: 'not-a-dataflow-action',
			record: { tagName: 'GSEControl', id: 'gcb-own' },
			unexpectedQueries: ['//default:GSEControl[@appID="moved"]'],
		},
		"gcb-own's confRev raised, its data set untouched → refused on the control block, not a dataflow action":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'GSEControl', id: 'gcb-own' },
						{ attributes: { confRev: '2' } },
					)
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'GSEControl', id: 'gcb-own' },
				unexpectedQueries: ['//default:GSEControl[@name="gcb-own"][@confRev="2"]'],
			},
		"an entry added to DS_MIXED and gcb-mixed's confRev lowered → refused on the control block, not a dataflow action":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'DataSet', id: 'ds-mixed' },
						{
							tagName: 'FCDA',
							attributes: {
								ldInst: 'LD0',
								prefix: '',
								lnClass: 'PTOC',
								lnInst: '1',
								doName: 'Beh',
								daName: 'stVal',
								fc: 'ST',
							},
						},
					)
					await tx.update(
						{ tagName: 'GSEControl', id: 'gcb-mixed' },
						{ attributes: { confRev: '0' } },
					)
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'GSEControl', id: 'gcb-mixed' },
				unexpectedQueries: ['//default:GSEControl[@name="gcb-mixed"][@confRev="0"]'],
			},
		"X's owner set to this project and its value changed → refused on the IED, its owner changed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-x' }, { attributes: { owner: 'importer' } })
				await tx.update({ tagName: 'Val', id: 'val-x-beh' }, { value: '2' })
			},
			reason: 'owner-changed',
			record: { tagName: 'IED', id: 'ied-x' },
			expectedQueries: ['//default:IED[@name="X"][@owner="exporter"]', '//default:Val[.="1"]'],
		},
		"X's owner removed and its value changed → refused on the IED, its owner changed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-x' }, { attributes: { owner: '' } })
				await tx.update({ tagName: 'Val', id: 'val-x-beh' }, { value: '2' })
			},
			reason: 'owner-changed',
			record: { tagName: 'IED', id: 'ied-x' },
			expectedQueries: ['//default:IED[@name="X"][@owner="exporter"]', '//default:Val[.="1"]'],
		},
		'S given to the project "exporter", then registered under gcb-ext → refused on the IEDName, S no longer this project\'s':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update({ tagName: 'IED', id: 'ied-s' }, { attributes: { owner: 'exporter' } })
					await tx.addChild(
						{ tagName: 'GSEControl', id: 'gcb-ext' },
						{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'S' },
					)
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'IEDName' },
				expectedQueries: ['//default:IED[@name="S"][@owner="importer"]'],
				unexpectedQueries: ['//default:GSEControl[@name="gcb-ext"]/default:IEDName'],
			},
		'gcb-own deleted, its only client S of this project → refused on the control block, never removed':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'GSEControl', id: 'gcb-own' })
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'GSEControl', id: 'gcb-own' },
				expectedQueries: ['//default:GSEControl[@name="gcb-own"]'],
			},
		"F's registration removed from gcb-mixed (F is the other project's) → refused on the IEDName": {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'IEDName', id: 'iedname-mixed-f' })
			},
			reason: 'not-a-dataflow-action',
			record: { tagName: 'IEDName', id: 'iedname-mixed-f' },
			expectedQueries: ['//default:GSEControl[@name="gcb-mixed"]/default:IEDName[.="F"]'],
		},
		'the template ext-in1 bound to S and its intAddr changed → refused on the input, not a dataflow action':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'ExtRef', id: 'ext-in1' },
						{
							attributes: {
								iedName: 'S',
								ldInst: 'LD0',
								prefix: '',
								lnClass: 'IHMI',
								lnInst: '1',
								doName: 'Beh',
								daName: 'stVal',
								intAddr: 'in9',
							},
						},
					)
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'ExtRef', id: 'ext-in1' },
				expectedQueries: ['//default:ExtRef[@intAddr="in1"][not(@iedName)]'],
			},
		'X set to full, its value changed, then set to dataflow again → refused on the IED': {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-x' }, { attributes: { engRight: 'full' } })
				await tx.update({ tagName: 'Val', id: 'val-x-beh' }, { value: '2' })
				await tx.update({ tagName: 'IED', id: 'ied-x' }, { attributes: { engRight: 'dataflow' } })
			},
			reason: 'not-a-dataflow-action',
			record: { tagName: 'IED', id: 'ied-x' },
			unexpectedQueries: ['//default:Val[.="2"]'],
		},
		'DS_OWN deleted while gcb-own and rcb-own send it → refused on the data set, not a dataflow action':
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'DataSet', id: 'ds-own' })
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'DataSet', id: 'ds-own' },
				expectedQueries: ['//default:DataSet[@name="DS_OWN"]'],
			},
		// a-received-dataflow-ied-with-a-type-only-name-plate.xml: LGOS1 holds its GoCBRef and an empty setSrcRef, no name plate (the type gives paramRev 5)
		"LGOS1's supervision written, a vendor of a NamPlt created beside it → refused on the vendor, not the revision of a supervision":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'DAI', id: 'dai-x-lgos1' },
						{ tagName: 'Val', attributes: {}, value: 'SLD0/LLN0.gcb-s' },
					)
					const plate = await tx.addChild(
						{ tagName: 'LN', id: 'ln-x-lgos1' },
						{ tagName: 'DOI', attributes: { name: 'NamPlt' } },
					)
					await tx.addChild(plate, { tagName: 'DAI', attributes: { name: 'vendor' } })
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'DAI' },
				expectedQueries: ['//default:DAI[@name="setSrcRef"][not(default:Val)]'],
			},
		"LGOS1's supervision written, a paramRev of 99999 created where the type gives 5 → refused on the revision, not the type's value raised by 10000":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'DAI', id: 'dai-x-lgos1' },
						{ tagName: 'Val', attributes: {}, value: 'SLD0/LLN0.gcb-s' },
					)
					const plate = await tx.addChild(
						{ tagName: 'LN', id: 'ln-x-lgos1' },
						{ tagName: 'DOI', attributes: { name: 'NamPlt' } },
					)
					const revision = await tx.addChild(plate, {
						tagName: 'DAI',
						attributes: { name: 'paramRev' },
					})
					await tx.addChild(revision, { tagName: 'Val', attributes: {}, value: '99999' })
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'Val' },
				expectedQueries: ['//default:DAI[@name="setSrcRef"][not(default:Val)]'],
			},
		"LGOS1's supervision written, a paramRev of 10007 created where the type gives 5 → refused on the revision, only the type's value raised by 10000 is taken":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: (tx) => writeSupervisionAndNamePlate(tx, { revision: '10007' }),
				reason: 'not-a-dataflow-action',
				record: { tagName: 'Val' },
				expectedQueries: ['//default:DAI[@name="setSrcRef"][not(default:Val)]'],
			},
		"LGOS1's supervision written, its paramRev created with a valKind and a valImport → refused on the data attribute, only its name is taken":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: (tx) =>
					writeSupervisionAndNamePlate(tx, {
						revision: '10005',
						revisionAttributes: { valKind: 'Set', valImport: 'true' },
					}),
				reason: 'not-a-dataflow-action',
				record: { tagName: 'DAI' },
				expectedQueries: ['//default:DAI[@name="setSrcRef"][not(default:Val)]'],
			},
		"LGOS1's supervision written, an SDI created beside the paramRev of its NamPlt → refused on the SDI, only the paramRev is taken":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: (tx) => writeSupervisionAndNamePlate(tx, { revision: '10005', beside: 'SDI' }),
				reason: 'not-a-dataflow-action',
				record: { tagName: 'SDI' },
				expectedQueries: ['//default:DAI[@name="setSrcRef"][not(default:Val)]'],
			},
		"LGOS1's supervision written, a Private created beside the paramRev of its NamPlt → refused on the Private, only the paramRev is taken":
			{
				sourceXml: aReceivedDataflowIedWithATypeOnlyNamePlate,
				write: (tx) => writeSupervisionAndNamePlate(tx, { revision: '10005', beside: 'Private' }),
				reason: 'not-a-dataflow-action',
				record: { tagName: 'Private' },
				expectedQueries: ['//default:DAI[@name="setSrcRef"][not(default:Val)]'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})

// The preview collecting refusals lists every refused write in a received dataflow IED, each record once.
describe('tx.cleanUp.commitPrune - collecting, the writes refused in a received dataflow IED are listed', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"X's value changed and gcb-own's appID changed → both listed, each once": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'Val', id: 'val-x-beh' }, { value: '2' })
				await tx.update(
					{ tagName: 'GSEControl', id: 'gcb-own' },
					{ attributes: { appID: 'moved' } },
				)
				await tx.update({ tagName: 'GSEControl', id: 'gcb-own' }, { attributes: { desc: 'again' } })
			},
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<WriteTestCase>): Promise<void> {
		let listed: unknown[] = []
		let key: string | undefined
		try {
			await source.transaction(async function preview(tx) {
				await testCase.write(tx)
				const { refusals } = await tx.cleanUp.commitPrune({ collect: true })
				listed = refusals.map((refusal) => [refusal.key, refusal.meta])
			})
		} catch (error) {
			key = toDialecteError(error)?.key
		}
		expect(key).toBe('IED_DATAFLOW_WRITTEN')
		const ied = { tagName: 'IED', id: 'ied-x', name: 'X' }
		expect(listed).toEqual([
			[
				'IED_DATAFLOW_WRITTEN',
				{
					ied,
					record: { tagName: 'Val', id: 'val-x-beh' },
					status: 'updated',
					reason: 'not-a-dataflow-action',
				},
			],
			[
				'IED_DATAFLOW_WRITTEN',
				{
					ied,
					record: { tagName: 'GSEControl', id: 'gcb-own' },
					status: 'updated',
					reason: 'not-a-dataflow-action',
				},
			],
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
