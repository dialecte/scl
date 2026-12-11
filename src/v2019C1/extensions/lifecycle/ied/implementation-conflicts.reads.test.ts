import xcbrWithoutPos from '../update/transaction/fixtures/icd-p3-version-2-xcbr-type-without-pos.xml?raw'
import projectOneLNode from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-one-bound-lnode.xml?raw'
import projectTwentyLNodes from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-twenty-bound-lnodes.xml?raw'
import projectMappingData from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'
import { implementationConflicts } from './implementation-conflicts'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { ImplementationConflictsParams } from './implementation-conflicts-query.types'
import type { Config } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// The query reads a fixed number of times whatever the number of LNodes: the process section (2 calls), the logical
// nodes of every IED (2), the IED kinds (4), the logical nodes reached (1) and the data types (2). A document holding no
// LNode stops after its process section; one keeping no LNode after the IED kinds.
describe('query.lifecycle.implementationConflicts - its reads', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		params?: ImplementationConflictsParams
		expected: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'one LNode bound to XCBR1 → 11 query method calls': {
			// no specified naming, no data: the reads do not depend on them
			sourceXml: projectOneLNode,
			expected: 11,
		},
		'twenty LNodes bound across the six logical nodes → 11 query method calls, as for one': {
			// no specified naming, no data: the reads do not depend on them
			sourceXml: projectTwentyLNodes,
			expected: 11,
		},
		'the LNodes of the project mapping data, DOS, SDS and DAS → 11 query method calls, the mapping resolved in memory':
			{
				// five LNodes, three bound, two on no IED, their data mapped on their own and through their DOS
				sourceXml: projectMappingData,
				expected: 11,
			},
		'a document holding no LNode → 2 query method calls, the process section only': {
			// an IED file: no substation
			sourceXml: xcbrWithoutPos,
			expected: 2,
		},
		'limited to SUB1, an IED no LNode reaches → 8 query method calls, no logical node nor data type read':
			{
				// SUB1 holds LLN0 only: the five LNodes are read, none reaches it
				sourceXml: projectMappingData,
				params: { iedRef: { tagName: 'IED', id: 'sub1' } },
				expected: 8,
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		await expect(readsOfTheQuery({ query: source.query, params: testCase.params })).resolves.toBe(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The query method calls of one call of the query. */
async function readsOfTheQuery(params: {
	query: Core.Query<Config>
	params: ImplementationConflictsParams | undefined
}): Promise<number> {
	const counted = countQueryReads(params.query)
	await implementationConflicts(counted.query, params.params)
	return counted.reads.length
}
