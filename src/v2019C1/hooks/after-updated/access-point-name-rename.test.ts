import accessPointNamedByAFixIed from './fixtures/access-point-named-by-a-fix-ied.xml?raw'
import accessPointNamedByThreeSubscribers from './fixtures/access-point-named-by-three-subscribers.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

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
		// AP2 takes the name AP7 first: two access points of P1 would then hold it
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
