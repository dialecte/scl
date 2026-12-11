import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const CONTROL_BLOCKS = { sourceXml: controlBlocksAndTheirAddresses }
const ACCESS_POINTS = { sourceXml: accessPointNamesOnlyConnectedAp }

/** The first transaction: a GSE of LD0 naming gcb3 by names alone, under the ConnectedAP of P1 AP1. */
async function createNamesOnlyGse(tx: Scl.Transaction): Promise<void> {
	await addNamesOnlyAddress({
		tx,
		connectedAp: 'p1-ap1-connected',
		tagName: 'GSE',
		ldInst: 'LD0',
		cbName: 'gcb3',
	})
}

/** The first transaction: a ConnectedAP of P1 naming AP1 by names alone. */
async function createNamesOnlyConnectedAp(tx: Scl.Transaction): Promise<void> {
	await tx.addChild(
		{ tagName: 'SubNetwork', id: 'w1' },
		{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
	)
}

const NEW_GSE_CONTROL = {
	tagName: 'GSEControl',
	attributes: { name: 'gcb3', appID: 'gcb3' },
} as const

// An address a rename left on the old name because the names could not tell the element from another stays there for the
// whole transaction: a later rename of the transaction whose old name is that name does not pick it up, and the commit
// preview lists what the hook left, whatever the transaction made of the ambiguity afterwards. The ambiguity is judged
// over the transaction: another element counts as holding the name when it held it at any point of the transaction.
describe('the ambiguity of a rename is judged over the transaction, by the hook and by the commit preview', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'H1: a names-only GSE of LD0 gcb3, gcb1 renamed gcb3, the old gcb3 renamed gcb9, gcb1 (now gcb3) renamed back gcb1 -> the GSE stays on gcb3 (no second GSE gcb1) and is listed':
			{
				...CONTROL_BLOCKS,
				steps: [
					createNamesOnlyGse,
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb3' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb1' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP1"][@iedName="P1"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
					'//default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid="p1-ld0-gcb1-uuid"]',
				],
				// one GSE of LD0 gcb1 in the ConnectedAP: the bound one
				unexpectedQueries: [
					'//default:ConnectedAP[@apName="AP1"][@iedName="P1"][count(default:GSE[@ldInst="LD0"][@cbName="gcb1"]) > 1]',
				],
			},
		'H2: a names-only ConnectedAP of P1 AP1, AP2 renamed AP1, AP1 renamed AP7, AP2 (now AP1) renamed back AP2 -> the ConnectedAP stays on AP1 and is listed':
			{
				...ACCESS_POINTS,
				steps: [
					createNamesOnlyConnectedAp,
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP1' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP2' } },
						)
					},
				],
				notFollowed: ['ConnectedAP apName AP1 access-point-name-held-by-none'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP2"]'],
			},
		// the ambiguity is gone by the end of the transaction (the control block that held gcb3 is deleted again): the hook
		// left the GSE, so the preview lists it
		'H3: a names-only GSE of LD0 gcb3, a GSEControl gcb3 added, the old gcb3 renamed gcb9, the added one deleted -> the GSE stays on gcb3 and is listed':
			{
				...CONTROL_BLOCKS,
				steps: [
					createNamesOnlyGse,
					async (tx) => {
						const added = await tx.addChild({ tagName: 'LN0', id: 'p1-ld0-ln0' }, NEW_GSE_CONTROL)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
						await tx.delete(added)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP1"][@iedName="P1"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]'],
			},
		// the GSE is created after the rename, for the control block that took the old name: the rename left nothing
		'H4: the GSEControl gcb3 renamed gcb9, a GSEControl gcb3 added, a names-only GSE of LD0 gcb3 added -> nothing is listed and the commit binds the GSE to the added one':
			{
				...CONTROL_BLOCKS,
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
						await tx.addChild({ tagName: 'LN0', id: 'p1-ld0-ln0' }, NEW_GSE_CONTROL)
						await createNamesOnlyGse(tx)
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP1"][@iedName="P1"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
