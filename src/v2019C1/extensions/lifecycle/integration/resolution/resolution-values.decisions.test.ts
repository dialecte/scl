import {
	invalidResolution,
	placedThenUpdated,
	refusalFrom,
} from './__tests__/resolution-values-steps'

import { describe, expect, it } from 'vitest'

describe('apply: a decision value outside its set is refused before anything is written', () => {
	/** Values apply read as accept (or crashed on) at base: each is refused now, whatever the group. */
	const invalid: [string, unknown][] = [
		["'decline'", 'decline'],
		["'reject'", 'reject'],
		["{ action: 'skp' }", { action: 'skp' }],
		['{}', {}],
		['0', 0],
		['1', 1],
		['true', true],
		['null', null],
		["{ action: 'accept', values: 'x' }", { action: 'accept', values: 'x' }],
		["{ action: 'accept', values: null }", { action: 'accept', values: null }],
		["{ action: 'accept', values: ['a'] }", { action: 'accept', values: ['a'] }],
		["{ action: 'accept', values: { name: 1 } }", { action: 'accept', values: { name: 1 } }],
	]

	it.each(invalid)(
		'the decision %s is refused and the document is unchanged',
		async (_name, value) => {
			const { document, update, report, groupIds, bayDesc } = await placedThenUpdated()
			const before = await bayDesc()
			const decisions = new Map(groupIds.map((groupId) => [groupId, value]))

			const refusal = await refusalFrom(
				document.transaction((tx) =>
					tx.lifecycle.apply({ ...update, report, resolution: invalidResolution({ decisions }) }),
				),
			)

			expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
			expect(refusal.meta).toMatchObject({ field: 'decisions', key: groupIds[0], value })
			const after = await bayDesc()
			expect(after).toBe(before)
		},
	)

	it('decisions given as a plain object instead of a map are refused and the document is unchanged', async () => {
		const { document, update, report, groupIds, bayDesc } = await placedThenUpdated()
		const before = await bayDesc()
		const decisions = Object.fromEntries(groupIds.map((groupId) => [groupId, 'skip']))

		const refusal = await refusalFrom(
			document.transaction((tx) =>
				tx.lifecycle.apply({ ...update, report, resolution: invalidResolution({ decisions }) }),
			),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({ field: 'decisions' })
		const after = await bayDesc()
		expect(after).toBe(before)
	})
})
