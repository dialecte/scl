import { COPY_REFERENCE_DEFAULTS_BY_VERB } from './copy.constants'

import { describe, expect, it } from 'vitest'

// What a copy suggests for the references leaving it is one row per verb: the function copy and the bay copy drop the
// dataflow and keep the references naming a function or a node; the application copy keeps every family (pinned by the asd copy rows).
describe('the defaults of the references leaving a copy', () => {
	it.each([
		{
			verb: 'fsd' as const,
			expected: {
				'source-signal': 'skip',
				'control-signal': 'skip',
				'function-reference': 'accept',
				'terminal-node': 'accept',
			},
		},
		{
			verb: 'ssd' as const,
			expected: {
				'source-signal': 'skip',
				'control-signal': 'skip',
				'function-reference': 'accept',
				'terminal-node': 'accept',
			},
		},
	])('$verb → its families dropped or kept as the row says', ({ verb, expected }) => {
		expect(COPY_REFERENCE_DEFAULTS_BY_VERB[verb]).toEqual(expected)
	})
})
