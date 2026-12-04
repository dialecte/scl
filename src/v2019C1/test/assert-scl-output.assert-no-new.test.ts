import { assertNoNewSclOutputViolations } from './assert-scl-output'
import { runSclTestCases } from './hydrated-test'

import { XmlAssertionError } from '@dialecte/core/test'
import { describe, expect } from 'vitest'

import type { SclOutputCheck, SclOutputOptOut, SclOutputViolation } from './assert-scl-output.types'
import type { SclTest } from './hydrated-test.types'

describe('assertNoNewSclOutputViolations', () => {
	type TestCase = SclTest.BaseTestCase & {
		before: SclOutputViolation[]
		after: SclOutputViolation[]
		carried?: SclOutputViolation[]
		allowInvalidOutput?: SclOutputOptOut
		/** The checks that ran; every check when left out. */
		checks?: SclOutputCheck[]
		/** The error message; `undefined` when nothing is thrown. */
		expectedMessage: string | undefined
		/** The kind thrown: an assertion miss, or a test defect (plain `Error`); `undefined` when nothing is thrown. */
		expectedError: 'assertion' | 'plain' | undefined
	}

	const danglingLine =
		'[references] [dangling] <FunctionRef> functionUuid="x" points at no element of the document'
	const dangling: SclOutputViolation = {
		check: 'references',
		code: 'dangling',
		description: danglingLine,
		key: danglingLine,
	}
	const duplicateUuidLine =
		'[identity] duplicate-instance-uuid: uuid "y" is used by 2 elements (LNode)'
	const duplicateUuid: SclOutputViolation = {
		check: 'identity',
		code: 'duplicate-instance-uuid',
		description: duplicateUuidLine,
		key: duplicateUuidLine,
	}
	function missingChild(expected: string): SclOutputViolation {
		const message = `Element 'Substation': Missing child element(s). Expected is ${expected}.`
		return {
			check: 'xsd',
			code: 'missing-child',
			description: `[xsd] ${message}`,
			key: "[xsd] Element 'Substation': Missing child element(s).",
			message,
		}
	}

	const testCases: Record<string, TestCase> = {
		'no violation after → nothing': {
			before: [],
			after: [],
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a violation the input already held → not reported': {
			before: [dangling],
			after: [dangling],
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a violation the act added → reported under the label': {
			before: [dangling],
			after: [dangling, duplicateUuid],
			expectedMessage: `case › source: the document left is not a valid SCL file:\n  ${duplicateUuid.description}`,
			expectedError: 'assertion',
		},
		'a violation copied from a document the act read from → not reported': {
			before: [],
			after: [dangling],
			carried: [dangling],
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a violation the input held, the validator now expecting other children there → not reported': {
			before: [missingChild('one of ( Private, VoltageLevel )')],
			after: [missingChild('one of ( VoltageLevel )')],
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a second copy of a violation the input held → reported': {
			before: [dangling],
			after: [dangling, dangling],
			expectedMessage: `case › source: the document left is not a valid SCL file:\n  ${dangling.description}`,
			expectedError: 'assertion',
		},
		'a violation an opt-out tolerates by check and code → not reported': {
			before: [],
			after: [duplicateUuid],
			allowInvalidOutput: {
				reason: 'the clean-up under test removes the duplicate in a second step',
				violations: [{ check: 'identity', code: 'duplicate-instance-uuid' }],
			},
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a violation an opt-out tolerates by check alone → not reported': {
			before: [],
			after: [duplicateUuid],
			allowInvalidOutput: {
				reason: 'the clean-up runs later',
				violations: [{ check: 'identity' }],
			},
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a violation the opt-out does not list → still reported': {
			before: [],
			after: [duplicateUuid, dangling],
			allowInvalidOutput: {
				reason: 'the clean-up under test removes the duplicate in a second step',
				violations: [{ check: 'identity', code: 'duplicate-instance-uuid' }],
			},
			expectedMessage: `case › source: the document left is not a valid SCL file:\n  ${dangling.description}`,
			expectedError: 'assertion',
		},
		'an opt-out the case no longer needs → reported as stale': {
			before: [],
			after: [],
			allowInvalidOutput: {
				reason: 'the reference is repaired later',
				violations: [{ check: 'references', code: 'dangling' }],
			},
			expectedMessage:
				'case › source: the document left is not a valid SCL file:\n  [opt-out] allows references dangling, which the case no longer leaves: remove it',
			expectedError: 'plain',
		},
		'an opt-out for a check that did not run → not stale': {
			before: [],
			after: [],
			allowInvalidOutput: { reason: 'an empty category', violations: [{ check: 'xsd' }] },
			checks: ['schema', 'uniqueness', 'references', 'identity'],
			expectedMessage: undefined,
			expectedError: undefined,
		},
		'a violation added when the XSD validator did not run → reported, saying so': {
			before: [],
			after: [dangling],
			checks: ['schema', 'uniqueness', 'references', 'identity'],
			expectedMessage: `case › source: the document left is not a valid SCL file (checked without the XSD validator):\n  ${dangling.description}`,
			expectedError: 'assertion',
		},
		'an opt-out with an empty reason → refused': {
			before: [],
			after: [],
			allowInvalidOutput: { reason: '', violations: [{ check: 'identity' }] },
			expectedMessage:
				'case › source: allowInvalidOutput needs the reason the case leaves an invalid document, not an empty string',
			expectedError: 'plain',
		},
		'an opt-out with no violation → refused': {
			before: [],
			after: [],
			allowInvalidOutput: { reason: 'an orphan to clean up', violations: [] },
			expectedMessage:
				'case › source: allowInvalidOutput needs the violations the case may leave, not an empty list',
			expectedError: 'plain',
		},
	}

	function act(testCase: TestCase) {
		const thrown = captureThrown(() =>
			assertNoNewSclOutputViolations({
				before: testCase.before,
				after: testCase.after,
				carried: testCase.carried,
				label: 'case › source',
				allowInvalidOutput: testCase.allowInvalidOutput,
				checks: testCase.checks,
			}),
		)
		expect(captureErrorMessage(thrown)).toBe(testCase.expectedMessage)
		if (testCase.expectedError === 'assertion') {
			expect(thrown).toBeInstanceOf(XmlAssertionError)
			expect(thrown).toMatchObject({ name: 'AssertionError' })
		} else if (testCase.expectedError === 'plain') {
			expect(thrown).toBeInstanceOf(Error)
			expect(thrown).not.toBeInstanceOf(XmlAssertionError)
			expect(thrown).toMatchObject({ name: 'Error' })
		}
	}

	runSclTestCases.generic(testCases, act)
})

function captureThrown(run: () => void): unknown {
	try {
		run()
	} catch (error) {
		return error
	}
	return undefined
}

function captureErrorMessage(thrown: unknown): string | undefined {
	if (thrown === undefined) return undefined
	return thrown instanceof Error ? thrown.message : String(thrown)
}
