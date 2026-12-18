import applicationsXml from '../../move/fixtures/applications-with-functions-to-move.xml?raw'
import { applyCopy, ref, reportCopy } from './copy-helpers'
import { describeLevelRows } from './copy-placement-helpers'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { DecisionMapping } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { SclTest } from '@/v2019C1/test'

// applications-with-functions-to-move.xml: A6 sits on S1/VL1, composing F5 on S1/VL1/B1; A7 composes nothing.

// The Application is a primary of the placement like its Functions: when it sits on a level above the one all its
// Functions share, that level is a row too, so the Functions land on the mirror of their own level.
describe('asd copy - the level of the Application is a row', () => {
	type RowsCase = SclTest.BaseXmlTestCase & { copy: CopyCase; expected: string[] }

	const testCases: SclTest.TestCases<RowsCase> = {
		'A6 (on VL1, its F5 on B1) to VL2 → VL1 onto VL2, B1 onto VL2/B1 by name': {
			sourceXml: applicationsXml,
			copy: { verb: 'asd', ref: ref('Application', 'a6'), anchor: ref('VoltageLevel', 'vl2') },
			expected: [
				'VoltageLevel vl1 → vl2 (anchor) [vl2]',
				'Bay b1 → vl2-b1 (name) after vl1 [vl2 vl2-b1 vl2-b2]',
			],
		},
		'A7, composing nothing, to VL2 → no row': {
			sourceXml: applicationsXml,
			copy: { verb: 'asd', ref: ref('Application', 'a7'), anchor: ref('VoltageLevel', 'vl2') },
			expected: [],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RowsCase>): Promise<void> {
		const rows = reportCopy({ document: source, copy: testCase.copy }).then(describeLevelRows)
		await expect(rows).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('asd copy - the Functions land on the mirror of their level', () => {
	type LandedCase = SclTest.BaseXmlTestCase & { copy: CopyCase }

	const testCases: SclTest.TestCases<LandedCase> = {
		'A6 to VL2 → the copy of F5 under VL2/B1, not under VL2 itself': {
			sourceXml: applicationsXml,
			copy: { verb: 'asd', ref: ref('Application', 'a6'), anchor: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]/default:Function[@name="F5"][not(@uuid="f5")]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="VL2"]/default:Function'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<LandedCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A choice for the row of the level the Application sits on is judged like a choice for any level row of the copy: the
// fit check reads the same level set as the landing.
describe('asd copy - a choice for the row of the level of the Application refused at its entry', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		/** The consumer's choice for the row of S1/VL1. */
		decision: DecisionMapping
		expected: string
	}

	const testCases: SclTest.TestCases<RefusedCase> = {
		'A6 to VL2, VL1 chosen to be created → OPTION_NOT_AVAILABLE, a copy creates no level': {
			sourceXml: applicationsXml,
			copy: { verb: 'asd', ref: ref('Application', 'a6'), anchor: ref('VoltageLevel', 'vl2') },
			decision: { create: {} },
			expected: 'OPTION_NOT_AVAILABLE',
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const resolution = { mappings: new Map([['vl1', testCase.decision]]) }
		const reported = reportCopy({ document: source, copy: testCase.copy, resolution }).then(
			() => 'reported',
			(error: unknown) => toDialecteError(error)?.key ?? String(error),
		)
		const applied = applyCopy({ document: source, copy: testCase.copy, resolution })
		await expect(Promise.all([reported, applied])).resolves.toEqual([
			testCase.expected,
			testCase.expected,
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
