import { actSteps } from './__tests__/control-block-address-test-steps'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	ControlBlockAddressTestCase,
	Write,
} from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: accessPointNamesOnlyConnectedAp }

/** A ConnectedAP of P1 AP1 naming its access point by names alone, under the SubNetwork W1. */
async function addConnectedApOfAp1(tx: Scl.Transaction): Promise<void> {
	await tx.addChild(
		{ tagName: 'SubNetwork', id: 'w1' },
		{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
	)
}

function renameAccessPoint(params: { id: string; name: string }): Write {
	return async (tx) => {
		await tx.update(
			{ tagName: 'AccessPoint', id: params.id },
			{ attributes: { name: params.name } },
		)
	}
}

// access-point-names-only-connected-ap.xml: the commit preview reads each rename again on the staged state, as the hook
// judged it: a name the access point or another one held between two renames of the transaction still counts, and a
// later write to the renamed access point moves nothing of when a reference was created.
describe('the commit preview of an access point renamed twice in the transaction agrees with the hook', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'W1: a names-only ConnectedAP of P1 AP1, AP2 renamed AP7, AP1 renamed AP7 (ambiguous), AP2 renamed back, AP1 renamed AP8 -> the ConnectedAP stays on AP1 and is listed':
			{
				...FIXTURE,
				steps: [
					addConnectedApOfAp1,
					async (tx) => {
						await renameAccessPoint({ id: 'p1-ap2', name: 'AP7' })(tx)
						await renameAccessPoint({ id: 'p1-ap1', name: 'AP7' })(tx)
						await renameAccessPoint({ id: 'p1-ap2', name: 'AP2' })(tx)
						await renameAccessPoint({ id: 'p1-ap1', name: 'AP8' })(tx)
					},
				],
				notFollowed: ['ConnectedAP apName AP1 access-point-name-held-by-none'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: [
					'//default:ConnectedAP[@apName="AP7"]',
					'//default:ConnectedAP[@apName="AP8"]',
				],
			},
		'W2: a second AP1 added, AP1 renamed AP7 (ambiguous), a ConnectedAP of the added one created, AP7 renamed AP8 -> only the ConnectedAP of before is listed':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addConnectedApOfAp1(tx)
						await tx.addChild(
							{ tagName: 'Communication', id: 'communication' },
							{ tagName: 'SubNetwork', attributes: { name: 'W2', type: '8-MMS' } },
						)
					},
					async (tx) => {
						await tx.addChild(
							{ tagName: 'IED', id: 'p1' },
							{ tagName: 'AccessPoint', attributes: { name: 'AP1' } },
						)
						await renameAccessPoint({ id: 'p1-ap1', name: 'AP7' })(tx)
						const [subNetwork] = await tx.findByAttributes({
							tagName: 'SubNetwork',
							attributes: { name: 'W2' },
						})
						await tx.addChild(subNetwork, {
							tagName: 'ConnectedAP',
							attributes: { iedName: 'P1', apName: 'AP1' },
						})
						await renameAccessPoint({ id: 'p1-ap1', name: 'AP8' })(tx)
					},
				],
				notFollowed: ['ConnectedAP apName AP1 access-point-name-held-by-another'],
				expectedQueries: [
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="P1"][@apName="AP1"]',
					'//default:SubNetwork[@name="W2"]/default:ConnectedAP[@iedName="P1"][@apName="AP1"]',
				],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
