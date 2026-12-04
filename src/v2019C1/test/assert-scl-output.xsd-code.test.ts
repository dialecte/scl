import { xsdCodeOf } from './assert-scl-output'
import { runSclTestCases } from './hydrated-test'

import { describe, expect } from 'vitest'

import { SCL_NAMESPACES } from '@/v2019C1/config'

import type { SclXsdCode } from './assert-scl-output.types'
import type { SclTest } from './hydrated-test.types'

describe('xsdCodeOf', () => {
	type TestCase = SclTest.BaseTestCase & { message: string; expected: SclXsdCode }

	const scl = `{${SCL_NAMESPACES.default.uri}}`
	const testCases: Record<string, TestCase> = {
		'a value refused by its pattern → pattern': {
			message: `Element '${scl}Function', attribute 'uuid': [facet 'pattern'] The value 'x' is not accepted by the pattern '[0-9a-f]{8}'.`,
			expected: 'pattern',
		},
		'a value outside its type → value': {
			message: `Element '${scl}LNode', attribute 'lnClass': 'DomainLN' is not a valid value of the union type '${scl}tLNClassEnum'.`,
			expected: 'value',
		},
		'a required child missing → missing-child': {
			message: `Element '${scl}Substation': Missing child element(s). Expected is one of ( ${scl}VoltageLevel ).`,
			expected: 'missing-child',
		},
		'a child where it is not expected → unexpected-child': {
			message: `Element '${scl}Substation': This element is not expected. Expected is one of ( ${scl}Header ).`,
			expected: 'unexpected-child',
		},
		'a required attribute missing → required-attribute': {
			message: `Element '${scl}Header': The attribute 'uuid' is required but missing.`,
			expected: 'required-attribute',
		},
		'an attribute its element does not declare → unknown-attribute': {
			message: `Element '${scl}Bay', attribute 'colour': The attribute 'colour' is not allowed.`,
			expected: 'unknown-attribute',
		},
		'two elements with one unique key → duplicate-key': {
			message: `Element '${scl}LNode': Duplicate key-sequence ['1'] in unique identity-constraint '${scl}uniqueLNodeInFunctionB'.`,
			expected: 'duplicate-key',
		},
		'a key reference naming nothing → keyref': {
			message: `Element '${scl}LN0': No match found for key-sequence ['LLN0Type', 'LLN0'] of keyref '${scl}ref2LNodeTypeLLN0'.`,
			expected: 'keyref',
		},
		'any other message → other': {
			message: `Element '${scl}LNode', attribute 'lnClass': Warning: No precomputed value available, the value was either invalid or something strange happened.`,
			expected: 'other',
		},
	}

	function act(testCase: TestCase) {
		expect(xsdCodeOf(testCase.message)).toBe(testCase.expected)
	}

	runSclTestCases.generic(testCases, act)
})
