import { actSteps } from './__tests__/control-block-address-test-steps'
import accessPointsNamedByEveryReferrer from './fixtures/access-points-named-by-every-referrer.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { expectExportedQueries } from '@/v2019C1/test/expect-exported-queries'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: accessPointsNamedByEveryReferrer }

// access-points-named-by-every-referrer.xml: P1's AP1 is named by a KDC, a ServerAt and a ConnectedAP that a first
// transaction creates by names (the commit binds no apUuid to an access point that was there before), and by the apRef
// of two ExtCtrl that already carry an lnUuid. Each follows the rename of the access point by names alone.
describe('an access point renamed carries its name to the KDC, the ServerAt and the ExtCtrl naming it by names alone', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'N1: a KDC of P2 naming P1 AP1 by names, AP1 renamed AP7 -> the KDC takes apName AP7': {
			...FIXTURE,
			steps: [
				async (tx) => {
					await tx.addChild(
						{ tagName: 'IED', id: 'p2' },
						{ tagName: 'KDC', attributes: { iedName: 'P1', apName: 'AP1' } },
					)
				},
				async (tx) => {
					await tx.update({ tagName: 'AccessPoint', id: 'p1-ap1' }, { attributes: { name: 'AP7' } })
				},
			],
			expectedQueries: ['//default:IED[@name="P2"]/default:KDC[@iedName="P1"][@apName="AP7"]'],
			unexpectedQueries: ['//default:KDC[@apName="AP1"]'],
		},
		'N2: a ServerAt of AP2 of P1 naming AP1 by names, AP1 renamed AP7 -> the ServerAt takes apName AP7':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ tagName: 'ServerAt', attributes: { apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				expectedQueries: ['//default:AccessPoint[@name="AP2"]/default:ServerAt[@apName="AP7"]'],
				unexpectedQueries: ['//default:ServerAt[@apName="AP1"]'],
			},
		'N3: an ExtCtrl of P2 naming P1 AP1 with its lnUuid, AP1 renamed AP7 -> the ExtCtrl takes apRef AP7 and keeps its lnUuid':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				expectedQueries: [
					'//default:IED[@name="P2"]//default:ExtCtrl[@iedName="P1"][@apRef="AP7"][@lnUuid="p1-ggio1-uuid"]',
				],
				unexpectedQueries: ['//default:IED[@name="P2"]//default:ExtCtrl[@apRef="AP1"]'],
			},
		'N3b: an ExtCtrl of P1 with iedName @ naming AP1, AP1 renamed AP7 -> the ExtCtrl takes apRef AP7 and keeps iedName @':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				expectedQueries: [
					'//default:IED[@name="P1"]//default:ExtCtrl[@iedName="@"][@apRef="AP7"][@lnUuid="p1-ggio2-uuid"]',
				],
				unexpectedQueries: ['//default:IED[@name="P1"]//default:ExtCtrl[@apRef="AP1"]'],
			},
		// P2 takes the name P1 and gives it back, then AP1 of the first P1 is renamed: the references naming the IED by its name
		// cannot tell it from the other, the ServerAt and the iedName @ (placed by their position) can
		'N2b: P2 renamed P1 and back, then AP1 of P1 renamed AP7 -> the ServerAt and the ExtCtrl of P1 follow, the ConnectedAP and the ExtCtrl of P2 stay on AP1 and are listed ied-name-shared':
			{
				...FIXTURE,
				allowIncoherentReferences:
					'the ConnectedAP and the ExtCtrl of P2 name the gone AP1: the rename left them while another IED held the name P1',
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ tagName: 'ServerAt', attributes: { apName: 'AP1' } },
						)
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P2' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				notFollowed: [
					'ConnectedAP apName AP1 ied-name-shared',
					'ExtCtrl apRef AP1 ied-name-shared',
				],
				expectedQueries: [
					'//default:AccessPoint[@name="AP2"]/default:ServerAt[@apName="AP7"]',
					'//default:IED[@name="P1"]//default:ExtCtrl[@iedName="@"][@apRef="AP7"]',
					'//default:ConnectedAP[@iedName="P1"][@apName="AP1"]',
					'//default:IED[@name="P2"]//default:ExtCtrl[@iedName="P1"][@apRef="AP1"]',
				],
				unexpectedQueries: ['//default:ServerAt[@apName="AP1"]'],
			},
	}

	/** The act of the control block address cases, then the cases' queries asserted inside the case: a missed one is an assertion. */
	async function act(
		params: SclTest.ActParams<ControlBlockAddressTestCase>,
	): Promise<SclTest.ActResult> {
		const result = await actSteps(params)
		await expectExportedQueries({ act: params })
		return result
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})
