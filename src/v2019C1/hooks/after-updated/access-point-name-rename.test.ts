import { actSteps } from './__tests__/control-block-address-test-steps'
import accessPointNamedByAFixIed from './fixtures/access-point-named-by-a-fix-ied.xml?raw'
import accessPointNamedByThreeSubscribers from './fixtures/access-point-named-by-three-subscribers.xml?raw'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

type TestCase = SclTest.BaseXmlTestCase & {
	/** The updates in order, each `{ tagName, id, attributes }`. */
	renames: { tagName: 'IED' | 'AccessPoint'; id: string; attributes: Record<string, string> }[]
	/** Records the transaction writes once: the number of its staged writes by id. */
	writtenOnce?: string[]
	/** The references the commit preview lists as left by a rename in an IED with the `fix` right, by id. */
	keptByRenames?: string[]
}

describe('an access point renamed carries its name to the apRef of the references naming it by name only', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// P2 names P1's AP1 four ways: a device (with an apUuid that does not apply), the access point by names, by apUuid, and by a ClientLN and an Association
		'AP1 of P1 renamed AP7 -> the IEDName naming a device, the ClientLN and the Association of P1 take AP7':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				renames: [{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } }],
				expectedQueries: [
					'//default:IEDName[@ldInst="LD0"][.="P1"][@apRef="AP7"]',
					'//default:IEDName[not(@ldInst)][@apUuid="p1-ap1-uuid"][.="P1"][@apRef="AP7"]',
					'//default:ClientLN[@iedName="P1"][@apRef="AP7"]',
					'//default:Association[@iedName="P1"][@apRef="AP7"]',
				],
				unexpectedQueries: [
					'//default:IEDName[.="P1"][@apRef="AP1"]',
					'//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
					'//default:Association[@iedName="P1"][@apRef="AP1"]',
				],
			},
		'AP1 of P1 renamed AP7 -> an IEDName naming it by apUuid is written once, one naming AP2 of P1 and a ClientLN of P3 are left':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				renames: [{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } }],
				writtenOnce: ['p2-names-by-uuid', 'p2-names-access-point'],
				expectedQueries: [
					'//default:IEDName[@apUuid="p1-ap1-uuid"][not(@ldInst)][@apRef="AP7"]',
					'//default:IEDName[.="P1"][@apRef="AP2"]',
					'//default:ClientLN[@iedName="P3"][@apRef="AP1"]',
				],
			},
		// P5 takes the name P1 before AP1 is renamed: the references may name either IED
		'AP1 of P1 renamed while another IED holds the name P1 -> no reference follows by name': {
			sourceXml: accessPointNamedByThreeSubscribers,
			allowInvalidOutput: {
				reason: 'two IEDs hold the name P1: the invalid document the rename must not guess in',
				violations: [{ check: 'uniqueness' }],
			},
			renames: [
				{ tagName: 'IED', id: 'p5', attributes: { name: 'P1' } },
				{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
			],
			expectedQueries: [
				'//default:IEDName[@ldInst="LD0"][.="P1"][@apRef="AP1"]',
				'//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
				'//default:Association[@iedName="P1"][@apRef="AP1"]',
			],
		},
		// AP2 takes the name AP7 and gives it back: while AP1 is renamed AP7, two access points of P1 hold it
		'AP1 of P1 renamed AP7 while AP2 of P1 holds AP7 -> no reference follows by name': {
			sourceXml: accessPointNamedByThreeSubscribers,
			allowInvalidOutput: {
				reason:
					'two access points of P1 hold the name AP7: the invalid document the rename must not guess in',
				violations: [{ check: 'uniqueness' }],
			},
			renames: [
				{ tagName: 'AccessPoint', id: 'p1-ap2', attributes: { name: 'AP7' } },
				{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
			],
			expectedQueries: [
				'//default:IEDName[@ldInst="LD0"][.="P1"][@apRef="AP1"]',
				'//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
			],
		},
		// AP2 takes the name AP1 first: AP1 then names AP2, no longer the access point renamed (the document stays valid)
		'AP1 of P1 renamed AP7 while AP2 of P1 holds AP1 -> no reference follows by name': {
			sourceXml: accessPointNamedByThreeSubscribers,
			renames: [
				{ tagName: 'AccessPoint', id: 'p1-ap2', attributes: { name: 'AP1' } },
				{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
			],
			expectedQueries: [
				'//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
				'//default:Association[@iedName="P1"][@apRef="AP1"]',
			],
			unexpectedQueries: ['//default:ClientLN[@iedName="P1"][@apRef="AP7"]'],
		},
		'P1 renamed P9 then its AP1 renamed AP7 -> the references end naming P9 and AP7': {
			sourceXml: accessPointNamedByThreeSubscribers,
			renames: [
				{ tagName: 'IED', id: 'p1', attributes: { name: 'P9' } },
				{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
			],
			expectedQueries: [
				'//default:IEDName[@ldInst="LD0"][.="P9"][@apRef="AP7"]',
				'//default:ClientLN[@iedName="P9"][@apRef="AP7"]',
				'//default:Association[@iedName="P9"][@apRef="AP7"]',
			],
		},
		'AP1 of P1 renamed AP7, the reference in an IED with the fix right -> left as it is': {
			sourceXml: accessPointNamedByAFixIed,
			renames: [{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } }],
			keptByRenames: ['p2-client-of-p1'],
			expectedQueries: ['//default:IED[@name="P2"]//default:ClientLN[@iedName="P1"][@apRef="AP1"]'],
		},
	}

	async function act({
		source,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(async (tx) => {
			for (const { tagName, id: recordId, attributes } of testCase.renames) {
				await tx.any.update({ tagName, id: recordId }, { attributes })
			}
			const written = tx.getStagedOperations().map((operation) => operation.newRecord?.id)
			for (const recordId of testCase.writtenOnce ?? []) {
				expect(written.filter((writtenId) => writtenId === recordId)).toHaveLength(1)
			}
			const kept = (await tx.cleanUp.commitPrune()).fixedKept
			expect(
				kept.filter((write) => write.step === 'renames').map((write) => write.record.id),
			).toEqual(testCase.keptByRenames ?? [])
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})

// access-point-names-only-connected-ap.xml: a ConnectedAP naming its access point by names alone (no apUuid) is what a
// first transaction leaves when it creates the ConnectedAP for an access point that was there before: the commit does
// not bind it. It follows its access point's rename by apName, as the references of the access point do.
describe('an access point renamed carries its name to the ConnectedAP naming it by names alone', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'A1: a names-only ConnectedAP of P1 AP1, AP1 renamed AP7 -> the ConnectedAP takes AP7': {
			sourceXml: accessPointNamesOnlyConnectedAp,
			steps: [
				async (tx) => {
					await tx.addChild(
						{ tagName: 'SubNetwork', id: 'w1' },
						{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
					)
				},
				async (tx) => {
					await tx.update({ tagName: 'AccessPoint', id: 'p1-ap1' }, { attributes: { name: 'AP7' } })
				},
			],
			expectedQueries: [
				'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="P1"][@apName="AP7"]',
			],
			unexpectedQueries: ['//default:ConnectedAP[@apName="AP1"]'],
		},
		'A3: a names-only ConnectedAP of P1 AP1, another IED named P1 as well, AP1 renamed AP7 -> the ConnectedAP stays on AP1 and is listed in notFollowed':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'F' } })
					},
				],
				notFollowed: ['ConnectedAP apName AP1 ied-name-shared'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
		// AP2 takes the name AP7 and gives it back: while AP1 is renamed AP7, two access points of P1 hold it
		'A4: a names-only ConnectedAP of P1 AP1, AP2 of P1 holding AP7, AP1 renamed AP7 -> the ConnectedAP stays on AP1 and is listed in notFollowed':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP7' } },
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
				notFollowed: ['ConnectedAP apName AP1 access-point-name-shared'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
		// AP2 takes the name AP1 first: the ConnectedAP then names AP2 as much as the access point renamed
		'A5: a names-only ConnectedAP of P1 AP1, AP2 of P1 holding AP1, AP1 renamed AP7 -> the ConnectedAP stays on AP1 and is listed in notFollowed':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP1' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				notFollowed: ['ConnectedAP apName AP1 access-point-name-shared'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})

// The ConnectedAP of an IED that holds the fix right and belongs to another project is left as it is, and the commit
// preview lists it as left by the rename; the rename itself, a write inside a fix IED, refuses the commit.
describe('an access point of a received fix IED renamed leaves the ConnectedAP naming it by names alone and lists it', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		/** The transactions committed before the rename: the ConnectedAP created by names, the IED given the fix right and another project as its owner. */
		setup: ((tx: Scl.Transaction) => Promise<void>)[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'A2: a names-only ConnectedAP of F AP1 (F fix, owner OTHER), AP1 renamed AP7 -> refused IED_FIXED_WRITTEN, the ConnectedAP unchanged and listed as left by the rename':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				setup: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'F', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'IED', id: 'f' },
							{ attributes: { engRight: 'fix', owner: 'OTHER' } },
						)
					},
				],
				expectedQueries: ['//default:ConnectedAP[@iedName="F"][@apName="AP1"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
	}

	async function act({
		source,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		for (const step of testCase.setup) {
			await source.transaction(step)
		}
		let kept: string[] = []
		let refusedKey: string | undefined
		try {
			await source.transaction(async function renameAndPreview(tx) {
				await tx.update({ tagName: 'AccessPoint', id: 'f-ap1' }, { attributes: { name: 'AP7' } })
				const preview = await tx.cleanUp.commitPrune({ collect: true })
				kept = preview.fixedKept
					.filter((write) => write.step === 'renames')
					.map((write) => write.record.tagName)
			})
		} catch (error) {
			refusedKey = toDialecteError(error)?.key
		}
		expect(refusedKey).toBe('IED_FIXED_WRITTEN')
		expect(kept).toEqual(['ConnectedAP'])
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})
