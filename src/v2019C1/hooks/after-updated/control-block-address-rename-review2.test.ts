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

/** A names-only GSE of LD0 under the ConnectedAP `connectedAp`, of gcb3 unless `cbName` says. */
function addGse(params: { connectedAp: string; cbName?: string }): Write {
	return async (tx) => {
		await addNamesOnlyAddress({
			tx,
			connectedAp: params.connectedAp,
			tagName: 'GSE',
			ldInst: 'LD0',
			cbName: params.cbName ?? 'gcb3',
		})
	}
}

/** A second GSEControl gcb3 in the LN0 of P1's LD0, then the original gcb3 renamed gcb9: its address stays. */
async function renameGcb3BesideAnother(tx: Scl.Transaction): Promise<void> {
	await tx.addChild(
		{ tagName: 'LN0', id: 'p1-ld0-ln0' },
		{ tagName: 'GSEControl', attributes: { name: 'gcb3', appID: 'gcb3-added', confRev: '1' } },
	)
	await tx.update({ tagName: 'GSEControl', id: 'p1-ld0-gcb3' }, { attributes: { name: 'gcb9' } })
}

// control-blocks-and-their-addresses.xml: the commit preview names the reason the hook gave, and lists the addresses the
// hook judged: the ones under the IED and the names of the time of the rename.
describe('the commit preview of a control block rename agrees with the hook on the reason and the addresses', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'X1: a names-only GSE of gcb3, a second gcb3 added, gcb3 renamed gcb9, then P2 renamed P1 and back -> the reason is the control block name, as the hook said':
			{
				...FIXTURE,
				steps: [
					addGse({ connectedAp: 'p1-ap2-connected' }),
					async (tx) => {
						await renameGcb3BesideAnother(tx)
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P2' } })
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-another'],
				expectedQueries: [
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
			},
		'X2: a names-only GSE of gcb3 under a ConnectedAP of P2, gcb3 of P1 renamed beside another, then the ConnectedAP moved to P1 -> not listed, the hook never judged it (the GSE of gcb1 follows gcb1 renamed gcb7)':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addGse({ connectedAp: 'p2-ap1-connected' })(tx)
						await addGse({ connectedAp: 'p1-ap2-connected', cbName: 'gcb1' })(tx)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
						await renameGcb3BesideAnother(tx)
						await tx.update(
							{ tagName: 'ConnectedAP', id: 'p2-ap1-connected' },
							{ attributes: { iedName: 'P1', apName: 'AP2' } },
						)
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P1"][@apName="AP2"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
					'//default:ConnectedAP[@apName="AP2"]/default:GSE[@cbName="gcb7"][@cbUuid="p1-ld0-gcb1-uuid"]',
				],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
