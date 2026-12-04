import { all } from './all'
import throughDataXml from './fixtures/implementation-only-lnodes-through-data.xml?raw'
import throughUnmappedDataXml from './fixtures/implementation-only-lnodes-through-unmapped-data.xml?raw'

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

// The data of the LNodes come from the process section already read, so the LNodes of implementation-only dataflows read
// through their data cost the same reads whether the data are mapped or not.
describe('all - the store reads of the LNodes of implementation-only dataflows through data', () => {
	type TestCase = SclTest.BaseXmlTestCase & { expectedStoreReads: number }

	const testCases: SclTest.TestCases<TestCase> = {
		// the fixture with its data mapped
		'eleven implementation-only dataflows, the data of ten LNodes mapped → the reads of the same document without the mappings':
			{
				sourceXml: throughDataXml,
				allowIncoherentReferences: 'the fixture holds a DOS naming no logical node on purpose',
				expectedStoreReads: 115,
			},
		// the same fixture with no data mapped
		'the same dataflows, the data not mapped': {
			sourceXml: throughUnmappedDataXml,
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
