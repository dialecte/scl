import { describeKeptReferenceGroups } from './bay-copy-helpers'
import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, reportCopy } from './copy-helpers'
import categoryXml from './fixtures/a-bay-with-a-category-naming-functions.xml?raw'
import { decideFamilies } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-with-a-category-naming-functions.xml: the category CB of B1 names F1 (in B1) and F9 (in B2).

const COPY = '//default:Bay[@name="B1_1"]'

type ReportedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase; expected: string[] }

/** The groups of references the report lists. */
async function actReported({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
	const listed = reportCopy({ document: source, copy: testCase.copy }).then(
		describeKeptReferenceGroups,
	)
	await expect(listed).resolves.toEqual(testCase.expected)
}

// The category the Bay holds names a Function outside it like a function reference: one group, kept by default.
describe('bay copy - a category naming a function outside the Bay, reported', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		// cb-f9 names F9 of B2; cb-f1 names F1 inside the Bay
		'B1 beside itself → one function-reference group, accepted, the one holder naming F9': {
			sourceXml: categoryXml,
			copy: B1_IN_VL1,
			expected: ['outside-references:function-reference accept: cb-f9 -> f9 deleted'],
		},
	}

	runSclTestCases.withoutExport({ testCases, act: actReported })
})

type WrittenCase = SclTest.BaseXmlTestCase & {
	copy: SsdCopyCase
	decide?: ReturnType<typeof decideFamilies>
}

/** Apply the copy as the case decides, committed. */
async function actApplied({
	testCase,
	source,
}: SclTest.ActParams<WrittenCase>): Promise<SclTest.ActResult> {
	await expect(
		applyCopy({ document: source, copy: testCase.copy, decide: testCase.decide }),
	).resolves.toBe('committed')
	return { assertOn: 'source' }
}

describe('bay copy - a category naming functions, written', () => {
	const testCases: SclTest.TestCases<WrittenCase> = {
		// cb-f9 names F9 of B2, which the copy does not hold; cb-f1 names F1 of B1, which the copy holds as F1
		'B1 beside itself → the copy of the category names F9 and the copy of F1': {
			sourceXml: categoryXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${COPY}//v2019C1:FunctionCategory[@name="CB"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/F9"][@functionUuid="f9"]`,
				`${COPY}//v2019C1:FunctionCategory[@name="CB"]/v2019C1:FunctionCatRef[@function="S1/VL1/B1_1/F1"]`,
			],
		},
		// cb-f9 names F9 of B2, which the copy does not hold
		'B1 beside itself, function-reference dropped → the copy of the category holds no reference to F9; the one naming its F1 stays':
			{
				sourceXml: categoryXml,
				copy: B1_IN_VL1,
				decide: decideFamilies({ 'function-reference': 'skip' }),
				expectedQueries: [
					`${COPY}//v2019C1:FunctionCategory[@name="CB"]/v2019C1:FunctionCatRef[@function="S1/VL1/B1_1/F1"]`,
					'//default:Bay[@name="B1"]//v2019C1:FunctionCatRef[@functionUuid="f9"]',
				],
				unexpectedQueries: [`${COPY}//v2019C1:FunctionCatRef[@functionUuid="f9"]`],
			},
	}

	runSclTestCases.withExport({ testCases, act: actApplied })
})
