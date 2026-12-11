import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { expectExportedQueries } from '@/v2019C1/test/expect-exported-queries'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The act of the cases: the steps, what the commit preview lists, then the cases' queries on the committed document. */
async function act(
	params: SclTest.ActParams<ControlBlockAddressTestCase>,
): Promise<SclTest.ActResult> {
	const result = await actSteps(params)
	await expectExportedQueries({ act: params })
	return result
}

/** A names-only ConnectedAP of P1 AP1 in the subnetwork w1. */
async function namesOnlyConnectedAp(tx: Scl.Transaction): Promise<void> {
	await tx.addChild(
		{ tagName: 'SubNetwork', id: 'w1' },
		{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
	)
}

// Pins what the commit preview lists for references a rename touched, green at the merge base: a reference naming the
// same element before the transaction and at its end is quiet; one naming several at the end is listed.
describe('the commit preview compares what a touched reference named before the transaction with what it names at the end', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4d: P1 renamed F while F holds it, then renamed back P1 -> nothing is listed, the ConnectedAP names the same IED':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					namesOnlyConnectedAp,
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'F' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
					},
				],
				notFollowed: [],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'F4e: gcb3 renamed gcb5 (the GSE follows), then that block deleted -> nothing is listed, the GSE carries the last name of the deleted block':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names gcb5, deleted with its block',
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.delete({ tagName: 'GSEControl', id: 'p1-ld0-gcb3' })
					},
				],
				notFollowed: [],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb5"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4g: F renamed P1, P1 renamed P9 (the ConnectedAP is left), P9 renamed back P1, F renamed back F -> nothing is listed, the ConnectedAP names the same IED':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					namesOnlyConnectedAp,
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'F' } })
					},
				],
				notFollowed: [],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4h: F renamed P1, then AP1 of P1 renamed AP7 (the ConnectedAP is left) -> the ConnectedAP is listed ied-name-shared, two IEDs named P1 at the end':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				allowInvalidOutput: {
					reason:
						'two IEDs named P1 are the state the renames leave, the case is what the preview lists then',
					violations: [{ check: 'uniqueness' }, { check: 'xsd' }],
				},
				steps: [
					namesOnlyConnectedAp,
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				notFollowed: ['ConnectedAP apName AP1 ied-name-shared'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})
