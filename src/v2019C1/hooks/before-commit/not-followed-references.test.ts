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
// naming it by names alone on the former name, and the commit preview lists them with why, in the registry order of the
// referrer tags. The other IED or access point takes the name and gives it back, so the document ends valid.
describe('tx.cleanUp.commitPrune - the references an access point rename left on its former name are listed', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'AP1 of P1 renamed AP7 while another IED holds the name P1 -> the IEDName, the ClientLN and the Association listed':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				renames: [
					{ tagName: 'IED', id: 'p5', attributes: { name: 'P1' } },
					{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
					{ tagName: 'IED', id: 'p5', attributes: { name: 'P5' } },
				],
				notFollowed: [
					'p2-association access-point-name-held-by-none',
					'p2-client-of-p1 access-point-name-held-by-none',
					'p2-names-device access-point-name-held-by-none',
				],
			},
		'AP1 of P1 renamed AP7 while AP2 of P1 holds AP7 -> the same references listed for the access point name':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				renames: [
					{ tagName: 'AccessPoint', id: 'p1-ap2', attributes: { name: 'AP7' } },
					{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } },
					{ tagName: 'AccessPoint', id: 'p1-ap2', attributes: { name: 'AP2' } },
				],
				notFollowed: [
					'p2-association access-point-name-held-by-none',
					'p2-client-of-p1 access-point-name-held-by-none',
					'p2-names-device access-point-name-held-by-none',
				],
			},
		'AP1 of P1 renamed AP7 -> every reference follows, none listed': {
			sourceXml: accessPointNamedByThreeSubscribers,
			renames: [{ tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP7' } }],
			notFollowed: [],
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		let listed: string[] = []
		await source.transaction(async (tx) => {
			for (const { tagName, id, attributes } of testCase.renames) {
				await tx.any.update({ tagName, id }, { attributes })
			}
			const { notFollowed } = await tx.cleanUp.commitPrune()
			listed = (notFollowed ?? []).map((reference) => `${reference.element.id} ${reference.reason}`)
		})
		expect(listed).toEqual(testCase.notFollowed)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
