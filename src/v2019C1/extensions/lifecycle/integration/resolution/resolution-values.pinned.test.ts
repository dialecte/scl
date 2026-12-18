import { placedThenUpdated, refusalFrom, UPDATED_DESC } from './__tests__/resolution-values-steps'

import { describe, expect, it } from 'vitest'

import type { GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

describe('apply: the decisions that were valid at base stay as they are', () => {
	const accepted: [string, GroupDecision][] = [
		["'accept'", 'accept'],
		["{ action: 'accept' }", { action: 'accept' }],
		["{ action: 'accept', values: {} }", { action: 'accept', values: {} }],
		["{ action: 'accept', values: { name: 'B9' } }", { action: 'accept', values: { name: 'B9' } }],
	]
	const skipped: [string, GroupDecision][] = [
		["'skip'", 'skip'],
		["{ action: 'skip' }", { action: 'skip' }],
	]

	it.each(accepted)('the decision %s writes the update', async (_name, value) => {
		const { document, update, report, groupIds, bayDesc } = await placedThenUpdated()
		const decisions = new Map(groupIds.map((groupId) => [groupId, value]))
		await document.transaction((tx) =>
			tx.lifecycle.apply({ ...update, report, resolution: { decisions } }),
		)
		const desc = await bayDesc()
		expect(desc).toBe(UPDATED_DESC)
	})

	it.each(skipped)('the decision %s writes nothing', async (_name, value) => {
		const { document, update, report, groupIds, bayDesc } = await placedThenUpdated()
		const before = await bayDesc()
		const decisions = new Map(groupIds.map((groupId) => [groupId, value]))
		await document.transaction((tx) =>
			tx.lifecycle.apply({ ...update, report, resolution: { decisions } }),
		)
		const after = await bayDesc()
		expect(after).toBe(before)
	})

	it('a decision for a group the report does not hold is refused DECISION_UNKNOWN', async () => {
		const { document, update, report } = await placedThenUpdated()
		const decisions = new Map<string, GroupDecision>([['no-such-group', 'accept']])
		const refusal = await refusalFrom(
			document.transaction((tx) =>
				tx.lifecycle.apply({ ...update, report, resolution: { decisions } }),
			),
		)
		expect(refusal.key).toBe('DECISION_UNKNOWN')
	})
})
