import { rewriteObjectReference } from './object-reference-rewrite'

import { describe, expect, it } from 'vitest'

import type { ObjectReferenceRename } from './object-reference-rewrite.types'

// The renames a pass naming a set of cloned IEDs gives: the clone `clone` of an IED TEMPLATE placed as P1 (its own
// values only, another IED may still be named TEMPLATE), its breaker given the prefix Q1; and an IED P2 renamed P9.
const RENAMES: readonly ObjectReferenceRename[] = [
	{ from: 'TEMPLATELD0', to: 'P1LD0', withinIed: 'clone' },
	{ from: 'TEMPLATELD0/Q0XCBR1', to: 'P1LD0/Q1XCBR1', withinIed: 'clone' },
	{ from: 'P2LD0', to: 'P9LD0' },
]

type RewriteCase = { value: string; iedId: string; expected: string | undefined }

const CASES: Readonly<Record<string, RewriteCase>> = {
	'a value of the clone naming its own device → moved': {
		value: 'TEMPLATELD0/LLN0.gcb1',
		iedId: 'clone',
		expected: 'P1LD0/LLN0.gcb1',
	},
	'a value of another IED naming TEMPLATE → stays': {
		value: 'TEMPLATELD0/LLN0.gcb1',
		iedId: 'other',
		expected: undefined,
	},
	'a value naming the renamed breaker → the longest name moved, its data path kept': {
		value: 'TEMPLATELD0/Q0XCBR1.Pos.stVal',
		iedId: 'clone',
		expected: 'P1LD0/Q1XCBR1.Pos.stVal',
	},
	'a name running on past the renamed one (P2LD01) → another device, stays': {
		value: 'P2LD01/LLN0.Beh',
		iedId: 'other',
		expected: undefined,
	},
	'a value written with surrounding blanks → moved, written without them': {
		value: '  P2LD0/LLN0.Beh\n',
		iedId: 'other',
		expected: 'P9LD0/LLN0.Beh',
	},
	'a value by uuid → stays': {
		value: '#UIDa6000000-0000-4000-8000-000000000001.Pos',
		iedId: 'clone',
		expected: undefined,
	},
}

describe('rewriteObjectReference - an object reference value under a set of renames', () => {
	for (const [title, { value, iedId, expected }] of Object.entries(CASES)) {
		it(title, () => {
			expect(rewriteObjectReference({ value, renames: RENAMES, iedId })).toBe(expected)
		})
	}
})
