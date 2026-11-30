import { rewriteObjectReference } from './object-reference-rewrite'

import { describe, expect, it } from 'vitest'

import type { ObjectReferenceRename } from './object-reference-rewrite.types'

// Two IEDs first named TEMPLATE renamed in one transaction (p1 to P1, p2 to P2): each moves the names its own values give
// it, and the names of one length both start a value with; the value of p2 names p2's own device.
const RENAMES: readonly ObjectReferenceRename[] = [
	{ from: 'TEMPLATELD0', to: 'P1LD0' },
	{ from: 'TEMPLATELD0', to: 'P2LD0', withinIed: 'p2' },
]

describe('rewriteObjectReference - two renames of one name', () => {
	it('a value of p2 naming TEMPLATELD0 → the rename within p2 wins: P2LD0', () => {
		expect(
			rewriteObjectReference({ value: 'TEMPLATELD0/LLN0.gcb1', renames: RENAMES, iedId: 'p2' }),
		).toBe('P2LD0/LLN0.gcb1')
	})
})
