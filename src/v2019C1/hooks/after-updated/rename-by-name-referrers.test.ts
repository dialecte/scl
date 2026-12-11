import { actSteps } from './__tests__/control-block-address-test-steps'
import accessPointsNamedByEveryReferrer from './fixtures/access-points-named-by-every-referrer.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe, expect } from 'vitest'

import aReceivedDataflowSubscriber from '@/v2019C1/extensions/dataflow/transaction/fixtures/subscribe/subscribe-supervision-received-dataflow-ied.xml?raw'
import { runSclTestCases } from '@/v2019C1/test'
import { expectExportedQueries } from '@/v2019C1/test/expect-exported-queries'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: accessPointsNamedByEveryReferrer }

/** The act of the control block address cases, then the cases' queries asserted inside the case: a missed one is an assertion. */
async function act(
	params: SclTest.ActParams<ControlBlockAddressTestCase>,
): Promise<SclTest.ActResult> {
	const result = await actSteps(params)
	await expectExportedQueries({ act: params })
	return result
}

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
		'N2b: P2 renamed P1 and back, then AP1 of P1 renamed AP7 -> the ServerAt and the ExtCtrl of P1 follow, the ConnectedAP and the ExtCtrl of P2 stay on AP1 and are listed access-point-name-held-by-none':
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
					'ConnectedAP apName AP1 access-point-name-held-by-none',
					'ExtCtrl apRef AP1 access-point-name-held-by-none',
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

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

// The preview reads a renamed control block when the logical device above it has a name another device of its IED held
// in the transaction; and it keeps a reference of a guarded IED only where the guard would hold its follow back.
describe('the commit preview reads a reference by the guard and the names of the parts above it', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// control-blocks-and-their-addresses.xml: P1 holds LD0 (gcb1, gcb3) and LD1; a first transaction adds a GSE naming LD0 gcb3 by names
		'N8: gcb3 renamed gcb5 (the GSE follows), then LD0 renamed LD1 while P1 holds LD1 -> the GSE is listed for its cbName and its ldInst, logical-device-inst-held-by-none':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names LD0 gcb5, which P1 holds no more',
				allowInvalidOutput: {
					reason:
						'two logical devices of P1 named LD1 are the state the renames leave, the case is what the preview lists then',
					violations: [{ check: 'uniqueness' }, { check: 'xsd' }],
				},
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'ConnectedAP', id: 'p1-ap1-connected' },
							{ tagName: 'GSE', attributes: { ldInst: 'LD0', cbName: 'gcb3' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD1' } })
					},
				],
				notFollowed: [
					'GSE cbName gcb5 logical-device-inst-held-by-none',
					'GSE ldInst LD0 logical-device-inst-held-by-none',
				],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb5"]'],
			},
		// subscribe-supervision-received-dataflow-ied.xml: X is received with the dataflow right, S is the project's; a first transaction adds T and an input of X naming S by names
		'N9: an IED T of the project and an input of X naming S by names added, then S renamed T while T holds it -> the input is listed, its follow being a dataflow action':
			{
				sourceXml: aReceivedDataflowSubscriber,
				allowIncoherentReferences: 'the input of X names S, which no IED holds at the end',
				allowInvalidOutput: {
					reason:
						'two IEDs named T are the state the rename leaves, the case is what the preview lists then',
					violations: [{ check: 'uniqueness' }, { check: 'xsd' }],
				},
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SCL', id: 'root' },
							{ tagName: 'IED', attributes: { name: 'T', owner: 'importer' } },
						)
						await tx.addChild(
							{ tagName: 'Inputs', id: 'inputs-x' },
							{
								tagName: 'ExtRef',
								attributes: {
									iedName: 'S',
									ldInst: 'LD0',
									prefix: '',
									lnClass: 'LLN0',
									doName: 'Beh',
									daName: 'stVal',
									intAddr: 'in1',
								},
							},
						)
					},
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'ied-s' }, { attributes: { name: 'T' } })
					},
				],
				notFollowed: ['ExtRef iedName S ied-name-held-by-none'],
				expectedQueries: ['//default:ExtRef[@intAddr="in1"][@iedName="S"]'],
			},
		// control-blocks-and-their-addresses.xml: P2's LD0 holds gcb3 only; a first transaction points P2's ConnectedAP at P3 by names alone and adds a GSE naming LD0 gcb1 by names under it
		'N10: the ConnectedAP pointed back at P2, then gcb3 of P2 renamed gcb1 -> the GSE, which named nothing, names it and is listed control-block-name-held-by-another':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names P2 LD0 gcb1 by names alone, which the renamed block holds',
				steps: [
					async (tx) => {
						const connectedAp = { tagName: 'ConnectedAP', id: 'p2-ap1-connected' } as const
						await tx.update(connectedAp, { attributes: { iedName: 'P3', apUuid: undefined } })
						await tx.addChild(connectedAp, {
							tagName: 'GSE',
							attributes: { ldInst: 'LD0', cbName: 'gcb1' },
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'ConnectedAP', id: 'p2-ap1-connected' },
							{ attributes: { iedName: 'P2' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p2-ld0-gcb3' },
							{ attributes: { name: 'gcb1' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb1 control-block-name-held-by-another'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P2"]/default:GSE[@cbName="gcb1"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

/** Thrown to drop the transaction once its preview is read: the commit would refuse the move it holds. */
const PREVIEW_ONLY = 'the preview is read, the transaction is dropped'

/** The act of a case whose last transaction the commit refuses: its preview read with the refusals collected, then dropped. */
async function actPreviewOnly(
	params: SclTest.ActParams<ControlBlockAddressTestCase>,
): Promise<SclTest.ActResult> {
	const { source, testCase } = params
	const last = testCase.steps.at(-1)
	if (!last) throw new Error('a case needs at least one step')
	for (const step of testCase.steps.slice(0, -1)) await source.transaction(step)
	let listed: string[] = []
	const dropped = source.transaction(async (tx) => {
		await last(tx)
		const preview = await tx.cleanUp.commitPrune({ collect: true })
		listed = (preview.notFollowed ?? []).map(
			(reference) =>
				`${reference.element.tagName} ${reference.attribute} ${reference.value} ${reference.reason}`,
		)
		throw new Error(PREVIEW_ONLY)
	})
	await expect(dropped).rejects.toThrow(PREVIEW_ONLY)
	expect(listed).toEqual(testCase.notFollowed ?? [])
	return { assertOn: 'source' }
}

// control-blocks-and-their-addresses.xml: P1's AP3 has no server; a first transaction points its ConnectedAP at P9 by names alone. A
// move of an access point to another IED is refused at the commit, but its preview (refusals collected) still reads it.
describe('the commit preview reads the part above a holder where the holder sits now', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'N11: the ConnectedAP pointed at P2, AP3 moved under P2, then renamed AP8 -> the ConnectedAP follows it and nothing is listed':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the ConnectedAP of AP3 names P9, which no IED holds',
				allowInvalidOutput: {
					reason:
						'the ConnectedAP of AP3 names P9, which no IED holds: the state the first transaction leaves',
					violations: [{ check: 'xsd' }],
				},
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'ConnectedAP', id: 'p1-ap3-connected' },
							{ attributes: { iedName: 'P9', apUuid: undefined } },
						)
					},
					async (tx) => {
						const ap3 = { tagName: 'AccessPoint', id: 'p1-ap3' } as const
						await tx.update(
							{ tagName: 'ConnectedAP', id: 'p1-ap3-connected' },
							{ attributes: { iedName: 'P2' } },
						)
						await tx.any.move(ap3, { parent: { tagName: 'IED', id: 'p2' } })
						await tx.update(ap3, { attributes: { name: 'AP8' } })
					},
				],
				notFollowed: [],
				// the dropped transaction leaves the first one's state
				expectedQueries: ['//default:ConnectedAP[@iedName="P9"][@apName="AP3"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actPreviewOnly })
})
