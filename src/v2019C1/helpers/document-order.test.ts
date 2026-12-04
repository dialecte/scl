import { sortInDocumentOrder } from './document-order'
import recordsAtMixedDepths from './fixtures/records-at-mixed-depths-with-private-levels.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The store calls that read records, counted by the dev perf counters. */
const STORE_READS = [
	'core::store::get',
	'core::store::getMany',
	'core::store::getByTagName',
	'core::store::getByAttributes',
	'core::store::getByDocumentId',
] as const

type RecordRef = { tagName: Scl.ElementsOf; id: string }
type TestCase = SclTest.BaseXmlTestCase & { given: RecordRef[]; expected: string[] }

/** Records handed in any order come back as the document holds them, whatever their depth. */
describe('sortInDocumentOrder - the records of mixed depth in document order', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'the Header, a Private of the root, an LN of A, the IED A, the IED C and a Private of the access point of A given scrambled → IED A before its LN, the Header and the Private of the root first, C last':
			{
				// Header and the root Private are the first children of the root, the IEDs follow; A holds a deeper LN, C is the last IED
				sourceXml: recordsAtMixedDepths,
				given: [
					{ tagName: 'IED', id: 'ied-c' },
					{ tagName: 'LN', id: 'ln-a2' },
					{ tagName: 'Private', id: 'private-root' },
					{ tagName: 'IED', id: 'ied-a' },
					{ tagName: 'Header', id: 'header' },
				],
				expected: ['header', 'private-root', 'ied-a', 'ln-a2', 'ied-c'],
			},
		'the two Privates of an access point, its Server and the LN0 of LD1 given scrambled → the Privates of the access point first, the Server after, then the LN0':
			{
				// the access point of A holds its two Privates before its Server, whose LN0 sits two levels below
				sourceXml: recordsAtMixedDepths,
				given: [
					{ tagName: 'LN0', id: 'ln0-a1' },
					{ tagName: 'Server', id: 'server-a' },
					{ tagName: 'Private', id: 'private-inner' },
					{ tagName: 'Private', id: 'private-ap' },
				],
				expected: ['private-ap', 'private-inner', 'server-a', 'ln0-a1'],
			},
		'the LN0 and LN of the three IEDs and of both LDevices of A given in reverse → LN0 before LN in each LDevice, the LDevices, then the IEDs in order':
			{
				// A has two LDevices, B and C one each: each LDevice lists its LN0 before its LN
				sourceXml: recordsAtMixedDepths,
				given: [
					{ tagName: 'LN', id: 'ln-c1' },
					{ tagName: 'LN0', id: 'ln0-c1' },
					{ tagName: 'LN', id: 'ln-b1' },
					{ tagName: 'LN0', id: 'ln0-b1' },
					{ tagName: 'LN', id: 'ln-a2' },
					{ tagName: 'LN0', id: 'ln0-a2' },
					{ tagName: 'LN', id: 'ln-a1' },
					{ tagName: 'LN0', id: 'ln0-a1' },
				],
				expected: ['ln0-a1', 'ln-a1', 'ln0-a2', 'ln-a2', 'ln0-b1', 'ln-b1', 'ln0-c1', 'ln-c1'],
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const records = await Promise.all(
				testCase.given.map((ref) => source.query.any.getRecord(ref)),
			)
			const sorted = await sortInDocumentOrder(source.query, {
				records: records.flatMap((record) => (record ? [record] : [])),
			})
			expect(sorted.map((record) => record.id)).toEqual(testCase.expected)
		},
	})
})

/** The ancestors of all the records are read at once: the store reads do not grow with the number of records. */
describe('sortInDocumentOrder - the store reads', () => {
	type ReadsCase = SclTest.BaseXmlTestCase & { few: RecordRef[]; many: RecordRef[] }

	const testCases: SclTest.TestCases<ReadsCase> = {
		'two LNs, then the LNs of three IEDs and of two LDevices, each in a parent of its own → as many store reads for the eight as for the two':
			{
				// every LN and LN0 sits in a LDevice of its own or of another IED: eight records, eight different parents
				sourceXml: recordsAtMixedDepths,
				few: [
					{ tagName: 'LN', id: 'ln-a1' },
					{ tagName: 'LN', id: 'ln-c1' },
				],
				many: [
					{ tagName: 'LN', id: 'ln-a1' },
					{ tagName: 'LN0', id: 'ln0-a1' },
					{ tagName: 'LN', id: 'ln-a2' },
					{ tagName: 'LN0', id: 'ln0-a2' },
					{ tagName: 'LN', id: 'ln-b1' },
					{ tagName: 'LN0', id: 'ln0-b1' },
					{ tagName: 'LN', id: 'ln-c1' },
					{ tagName: 'LN0', id: 'ln0-c1' },
				],
			},
	}

	runSclTestCases.withoutExport<ReadsCase>({
		testCases,
		dev: { perf: true },
		act: async ({ source, testCase }) => {
			async function storeReadsOfSorting(refs: RecordRef[]): Promise<number> {
				const records = await Promise.all(refs.map((ref) => source.query.any.getRecord(ref)))
				source.perf.reset()
				await sortInDocumentOrder(source.query, {
					records: records.flatMap((record) => (record ? [record] : [])),
				})
				const report = source.perf.report()
				return STORE_READS.reduce((sum, key) => sum + (report[key]?.count ?? 0), 0)
			}
			const few = await storeReadsOfSorting(testCase.few)
			const many = await storeReadsOfSorting(testCase.many)
			expect(many).toBe(few)
		},
	})
})
