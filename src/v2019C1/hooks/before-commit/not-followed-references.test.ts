import accessPointNamedByThreeSubscribers from '../after-updated/fixtures/access-point-named-by-three-subscribers.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & {
	/** The updates in order, each `{ tagName, id, attributes }`. */
	renames: { tagName: 'IED' | 'AccessPoint'; id: string; attributes: Record<string, string> }[]
	/** What the commit preview lists as not followed: `<element id> <reason>`. */
	notFollowed: string[]
}

// P2 names P1's AP1 by `apRef` in an IEDName naming a device, an IEDName naming the access point by its apUuid, a
// ClientLN and an Association. An access point renamed while its names cannot tell it from another leaves the references
// naming it by names alone on the former name, and the commit preview lists them with why.
describe('tx.cleanUp.commitPrune - the references an access point rename left on its former name are listed', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'AP1 of P1 renamed AP7 while another IED holds the name P1 -> the IEDName, the ClientLN and the Association listed':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				allowInvalidOutput: {
					reason: 'two IEDs hold the name P1: the invalid document the rename must not guess in',
					violations: [{ check: 'uniqueness' }],
				},
				renames: [
					{ tagName: 'IED', id: 'p5', attributes: { name: 'P1' } },
					{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
				],
				notFollowed: [
					'p2-names-device ied-name-shared',
					'p2-client-of-p1 ied-name-shared',
					'p2-association ied-name-shared',
				],
			},
		'AP1 of P1 renamed AP7 while AP2 of P1 holds AP7 -> the same references listed for the access point name':
			{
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
				notFollowed: [
					'p2-names-device access-point-name-shared',
					'p2-client-of-p1 access-point-name-shared',
					'p2-association access-point-name-shared',
				],
			},
		'AP1 of P1 renamed AP7 -> every reference follows, none listed': {
			sourceXml: accessPointNamedByThreeSubscribers,
			renames: [{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } }],
			notFollowed: [],
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		await source.transaction(async (tx) => {
			for (const { tagName, id, attributes } of testCase.renames) {
				await tx.any.update({ tagName, id }, { attributes })
			}
			const { notFollowed } = await tx.cleanUp.commitPrune()
			expect(
				(notFollowed ?? []).map((reference) => `${reference.element.id} ${reference.reason}`),
			).toEqual(testCase.notFollowed)
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})
