import { statedConfRevOf } from './conf-rev'

import { describe, expect, it } from 'vitest'

import type { StatedConfRev } from './conf-rev.types'

type TestCase = {
	params: { value: string | undefined; required: boolean }
	expected: StatedConfRev
}

/** What a control block's `confRev` is once the definition is applied: stated none is left alone only where it is optional. */
const testCases: Record<string, TestCase> = {
	'none, optional by the definition → nothing to raise': {
		params: { value: undefined, required: false },
		expected: { absent: true },
	},
	'none, required by the definition → invalid': {
		params: { value: undefined, required: true },
		expected: { refusal: 'invalid' },
	},
	'stated, optional by the definition → the value': {
		params: { value: '7', required: false },
		expected: { value: '7' },
	},
	'stated, required by the definition → the value': {
		params: { value: '7', required: true },
		expected: { value: '7' },
	},
	'empty, required by the definition → the value, for the raise to refuse': {
		params: { value: '', required: true },
		expected: { value: '' },
	},
}

describe('statedConfRevOf: the definition applied to a stated confRev', () => {
	for (const [name, { params, expected }] of Object.entries(testCases)) {
		it(name, () => {
			expect(statedConfRevOf(params)).toEqual(expected)
		})
	}
})
