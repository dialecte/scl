import { raiseRevision } from './conf-rev'
import { CONF_REV_STEP, CONF_REV_TYPE } from './conf-rev.constants'

import { describe, expect, it } from 'vitest'

import { REVISION_VALUE_TYPE } from '@/v2019C1/extensions/lifecycle/engine/revision-raises.constants'

import type { NextConfRev, RaiseRevisionParams } from './conf-rev.types'

type TestCase = { params: RaiseRevisionParams; expected: NextConfRev }

const int = REVISION_VALUE_TYPE
const unsignedInt = CONF_REV_TYPE

/** The raise of a revision by the common step, over the two types a revision has: `xs:int` and `xs:unsignedInt`. */
const testCases: Record<string, TestCase> = {
	'int, 10000 below the bound → raised to the greatest int': {
		params: { value: '2147473647', step: CONF_REV_STEP, type: int },
		expected: { next: '2147483647' },
	},
	'int, one past what the step allows → overflow': {
		params: { value: '2147473648', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'overflow' },
	},
	'int, at the bound → overflow': {
		params: { value: '2147483647', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'overflow' },
	},
	'int, the least int → raised, no wrap': {
		params: { value: '-2147483648', step: CONF_REV_STEP, type: int },
		expected: { next: '-2147473648' },
	},
	'int, one past the bound → invalid': {
		params: { value: '2147483648', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'invalid' },
	},
	'int, far past the bound (beyond 2^53) → invalid': {
		params: { value: '9007199254740993123', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'invalid' },
	},
	'int, a non-integer string → invalid': {
		params: { value: '1.5', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'invalid' },
	},
	'int, text → invalid': {
		params: { value: 'not-a-number', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'invalid' },
	},
	'int, empty → invalid': {
		params: { value: '', step: CONF_REV_STEP, type: int },
		expected: { refusal: 'invalid' },
	},
	'int, none → invalid': {
		params: { value: undefined, step: CONF_REV_STEP, type: int },
		expected: { refusal: 'invalid' },
	},
	'unsignedInt, 10000 below the bound → raised to the greatest unsigned int': {
		params: { value: '4294957295', step: CONF_REV_STEP, type: unsignedInt },
		expected: { next: '4294967295' },
	},
	'unsignedInt, one past what the step allows → overflow': {
		params: { value: '4294957296', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'overflow' },
	},
	'unsignedInt, at the bound → overflow': {
		params: { value: '4294967295', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'overflow' },
	},
	'unsignedInt, zero → raised': {
		params: { value: '0', step: CONF_REV_STEP, type: unsignedInt },
		expected: { next: '10000' },
	},
	'unsignedInt, one past the bound → invalid': {
		params: { value: '4294967296', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'invalid' },
	},
	'unsignedInt, far past the bound (beyond 2^53) → invalid': {
		params: { value: '18446744073709551617', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'invalid' },
	},
	'unsignedInt, negative → invalid': {
		params: { value: '-1', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'invalid' },
	},
	'unsignedInt, a non-integer string → invalid': {
		params: { value: '1.5', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'invalid' },
	},
	'unsignedInt, text → invalid': {
		params: { value: 'not-a-number', step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'invalid' },
	},
	'unsignedInt, none → invalid': {
		params: { value: undefined, step: CONF_REV_STEP, type: unsignedInt },
		expected: { refusal: 'invalid' },
	},
}

describe('raiseRevision: the bound of the type of a revision', () => {
	for (const [name, { params, expected }] of Object.entries(testCases)) {
		it(name, () => {
			expect(raiseRevision(params)).toEqual(expected)
		})
	}
})
