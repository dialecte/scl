import { assertDecisionsCoherent } from './decide'

import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import type { DecisionGroup, DecisionMap } from './diff.types'

/** A forced removal's group: the entry of a data set the device fixes, written whatever the decisions. */
function forcedGroup(): DecisionGroup {
	const ref = { tagName: 'FCDA', id: 'entry-1' }
	return {
		id: 'forced',
		change: 'removed',
		title: 'removed FCDA',
		primary: { change: 'removed', tagName: 'FCDA', instanceRef: ref, children: [], forced: true },
		companions: [],
		dependsOn: [],
		suggestedAction: 'accept',
		forced: true,
	}
}

describe('assertDecisionsCoherent (forced groups)', () => {
	it('a skip for a forced group -> refused, naming it', () => {
		const decisions: DecisionMap = new Map([['forced', 'skip']])
		let thrown: unknown
		try {
			assertDecisionsCoherent({ groups: [forcedGroup()], decisions })
		} catch (error) {
			thrown = error
		}
		const refusal = toDialecteError(thrown)
		expect({ key: refusal?.key, code: refusal?.code, meta: refusal?.meta }).toEqual({
			key: 'DECISION_FORCED',
			code: 'SCL2022',
			meta: { groupIds: ['forced'] },
		})
	})

	it('an accept for a forced group, or none -> ok', () => {
		expect(() =>
			assertDecisionsCoherent({
				groups: [forcedGroup()],
				decisions: new Map([['forced', 'accept']]),
			}),
		).not.toThrow()
		expect(() =>
			assertDecisionsCoherent({ groups: [forcedGroup()], decisions: new Map() }),
		).not.toThrow()
	})
})
