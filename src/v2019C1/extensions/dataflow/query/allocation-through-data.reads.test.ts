import { all } from './all'
import mappedXml from './fixtures/signals-naming-data-mapped-logical-nodes.xml?raw'
import unmappedXml from './fixtures/signals-naming-unmapped-data.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

/** The store calls that read records, counted by the dev perf counters. */
const STORE_READS = [
	'core::store::get',
	'core::store::getMany',
	'core::store::getByTagName',
	'core::store::getByAttributes',
	'core::store::getByDocumentId',
] as const

// Reading the data mappings of the logical nodes comes from the process section already read and from the one read of the
// logical nodes the LNode mapping makes: the same signals cost the same reads whether their data are mapped or not.
describe('all - the store reads of signals naming mapped data', () => {
	type TestCase = SclTest.BaseXmlTestCase & { expectedStoreReads: number }

	const testCases: SclTest.TestCases<TestCase> = {
		// every signal of F1 names data its logical nodes map to P1, P2, B1 or S
		'signals naming data mapped to logical nodes → the reads of the same document without the mappings':
			{
				sourceXml: mappedXml,
				allowIncoherentReferences: 'the fixture holds DOS naming no logical node on purpose',
				expectedStoreReads: 115,
			},
		// the same document with the DOS, SDS and DAS removed
		'the same signals, the data not mapped': {
			sourceXml: unmappedXml,
			allowIncoherentReferences:
				'the fixture holds an lnUuid and an extRefUuid naming nothing on purpose',
			expectedStoreReads: 115,
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		dev: { perf: true },
		act: async ({ source, testCase }) => {
			source.perf.reset()
			await all(source.query)
			const report = source.perf.report()
			const storeReads = STORE_READS.reduce((sum, key) => sum + (report[key]?.count ?? 0), 0)
			expect(storeReads).toEqual(testCase.expectedStoreReads)
		},
	})
})
