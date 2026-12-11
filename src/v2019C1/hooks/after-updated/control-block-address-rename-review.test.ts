import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	ControlBlockAddressTestCase,
	Write,
} from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: controlBlocksAndTheirAddresses }

/** Names-only GSE under the second ConnectedAP of P1 (the first one holds the bound addresses of the file). */
function addGse(params: { ldInst: string; cbName: string }): Write {
	return async (tx) => {
		await addNamesOnlyAddress({ tx, connectedAp: 'p1-ap2-connected', tagName: 'GSE', ...params })
	}
}

function renameControlBlock(params: { id: string; name: string }): Write {
	return async (tx) => {
		await tx.update({ tagName: 'GSEControl', id: params.id }, { attributes: { name: params.name } })
	}
}

function renameDevice(params: { id: string; inst: string }): Write {
	return async (tx) => {
		await tx.update({ tagName: 'LDevice', id: params.id }, { attributes: { inst: params.inst } })
	}
}

/** The writes one after the other, in one transaction. */
function inOneTransaction(...writes: Write[]): Write {
	return async (tx) => {
		for (const write of writes) await write(tx)
	}
}

/** A second GSEControl gcb3 in the LN0 of P1's LD0. */
function addControlBlockGcb3(tx: Scl.Transaction) {
	return tx.addChild(
		{ tagName: 'LN0', id: 'p1-ld0-ln0' },
		{ tagName: 'GSEControl', attributes: { name: 'gcb3', appID: 'gcb3-added', confRev: '1' } },
	)
}

// control-blocks-and-their-addresses.xml: the LN0 of P1's LD0 holds the GSEControls gcb1 and gcb3. The commit preview
// reads each rename again on the staged state and lists the addresses it left; an address that a later rename of the
// transaction followed (the hook wrote it) is none the earlier rename left.
describe('the commit preview lists no address that a later rename of the transaction followed', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'V1: names-only GSEs of gcb1 and gcb3, gcb1 renamed gcb9 then gcb3 renamed gcb1 -> both follow and nothing is listed':
			{
				...FIXTURE,
				steps: [
					inOneTransaction(
						addGse({ ldInst: 'LD0', cbName: 'gcb1' }),
						addGse({ ldInst: 'LD0', cbName: 'gcb3' }),
					),
					inOneTransaction(
						renameControlBlock({ id: 'p1-ld0-gcb1', name: 'gcb9' }),
						renameControlBlock({ id: 'p1-ld0-gcb3', name: 'gcb1' }),
					),
				],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@cbName="gcb9"][@cbUuid="p1-ld0-gcb1-uuid"]',
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@cbName="gcb1"][@cbUuid="p1-ld0-gcb3-uuid"]',
				],
			},
		'V2: names-only GSEs of gcb1 and gcb3, the two swapped through tmp -> each follows its control block and nothing is listed':
			{
				...FIXTURE,
				steps: [
					inOneTransaction(
						addGse({ ldInst: 'LD0', cbName: 'gcb1' }),
						addGse({ ldInst: 'LD0', cbName: 'gcb3' }),
					),
					inOneTransaction(
						renameControlBlock({ id: 'p1-ld0-gcb1', name: 'tmp' }),
						renameControlBlock({ id: 'p1-ld0-gcb3', name: 'gcb1' }),
						renameControlBlock({ id: 'p1-ld0-gcb1', name: 'gcb3' }),
					),
				],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@cbName="gcb3"][@cbUuid="p1-ld0-gcb1-uuid"]',
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@cbName="gcb1"][@cbUuid="p1-ld0-gcb3-uuid"]',
				],
			},
		'V3: names-only GSEs of LD0 gcb3 and of LD1 gcb1, LD0 renamed LD7 then LD1 renamed LD0 -> both follow and nothing is listed':
			{
				...FIXTURE,
				steps: [
					inOneTransaction(
						addGse({ ldInst: 'LD0', cbName: 'gcb3' }),
						addGse({ ldInst: 'LD1', cbName: 'gcb1' }),
					),
					inOneTransaction(
						renameDevice({ id: 'p1-ld0', inst: 'LD7' }),
						renameDevice({ id: 'p1-ld1', inst: 'LD0' }),
					),
				],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@ldInst="LD7"][@cbName="gcb3"][@cbUuid="p1-ld0-gcb3-uuid"]',
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid="p1-ld1-gcb1-uuid"]',
				],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})

// An address that a rename left on its old names stays listed after a later write of the transaction changed the other
// name (the control block deleted, the logical device renamed): the preview reads the names the elements held when the
// rename was made, as the hook did.
describe('the commit preview lists an address a rename left when the other name changed afterwards', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'L1: a names-only GSE of LD0 gcb3, a second gcb3 added, gcb3 renamed gcb9 (ambiguous), the added one deleted, LD0 renamed LD7 -> the GSE stays and is listed':
			{
				...FIXTURE,
				steps: [
					addGse({ ldInst: 'LD0', cbName: 'gcb3' }),
					async (tx) => {
						const added = await addControlBlockGcb3(tx)
						await renameControlBlock({ id: 'p1-ld0-gcb3', name: 'gcb9' })(tx)
						await tx.delete(added)
						await renameDevice({ id: 'p1-ld0', inst: 'LD7' })(tx)
					},
				],
				notFollowed: ['GSE cbName gcb3 logical-device-inst-held-by-none'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"][not(@cbUuid)]'],
			},
		'L2: a names-only GSE of LD0 gcb3, LD1 renamed LD0 and LD0 renamed LD7 (ambiguous), then gcb3 renamed gcb9 -> the GSE stays and is listed':
			{
				...FIXTURE,
				steps: [
					addGse({ ldInst: 'LD0', cbName: 'gcb3' }),
					inOneTransaction(
						renameDevice({ id: 'p1-ld1', inst: 'LD0' }),
						renameDevice({ id: 'p1-ld0', inst: 'LD7' }),
						renameControlBlock({ id: 'p1-ld0-gcb3', name: 'gcb9' }),
					),
				],
				notFollowed: ['GSE ldInst LD0 logical-device-inst-held-by-another'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"][not(@cbUuid)]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})

// A control block added beside gcb3, gcb3 renamed (ambiguous, its address stays), and an address of the added one created
// after that rename: the later write to the renamed control block (a second rename, a description) moves nothing of
// when the address was created.
describe('the commit preview takes the first update of a renamed record as the moment of its rename', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'T1: gcb3 added, gcb3 renamed gcb9 (ambiguous), an address of the added one created, gcb9 renamed gcb8 -> only the address of before is listed':
			{
				...FIXTURE,
				steps: [
					addGse({ ldInst: 'LD0', cbName: 'gcb3' }),
					async (tx) => {
						await tx.addChild(
							{ tagName: 'LN0', id: 'p1-ld0-ln0' },
							{
								tagName: 'GSEControl',
								attributes: { name: 'gcb3', appID: 'gcb3-added', confRev: '1' },
							},
						)
						await renameControlBlock({ id: 'p1-ld0-gcb3', name: 'gcb9' })(tx)
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap3-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
						await renameControlBlock({ id: 'p1-ld0-gcb3', name: 'gcb8' })(tx)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-another'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
					'//default:ConnectedAP[@apName="AP3"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
