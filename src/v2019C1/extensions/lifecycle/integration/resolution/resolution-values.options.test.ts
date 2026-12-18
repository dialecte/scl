import {
	invalidResolution,
	placedThenUpdated,
	refusalFrom,
} from './__tests__/resolution-values-steps'

import { describe, expect, it } from 'vitest'

/** Values of the options that were read as the default (or crashed) at base: each is refused now. */
const invalidOptions: [string, string, unknown][] = [
	['referencesByName', "'nevr'", 'nevr'],
	['referencesByName', '1', 1],
	['keepNameTypesFrom', "'sorce'", 'sorce'],
	['boundLogicalNodeTypes', "'kep'", 'kep'],
	['sharedFunctions', "'merg'", 'merg'],
	['notPermitted', "'decid'", 'decid'],
	['supervision', "'keep'", 'keep'],
	['inputProposals', "'al'", 'al'],
	['inputProposals', '1', 1],
	['inputProposals', 'a map with a null value', new Map([['input-1', null]])],
	[
		'inputProposals',
		'a map with a number as its key',
		new Map([[1, { tagName: 'Bay', id: 'bay-1' }]]),
	],
	['takeOver', "'al'", 'al'],
	['takeOver', 'a list holding null', [null]],
	['keep', "'al'", 'al'],
	['keep', 'a list holding an empty object', [{}]],
	['consumerManagedTags', 'a string', 'Bay'],
	['consumerManagedTags', '1', 1],
	['consumerManagedTags', 'a list holding 1', [1]],
]

describe('report: an option value outside its set is refused up front', () => {
	it.each(invalidOptions)('%s given %s is refused', async (field, _name, value) => {
		const { document, update } = await placedThenUpdated()

		const refusal = await refusalFrom(
			document.query.lifecycle.report({
				...update,
				resolution: invalidResolution({ [field]: value }),
			}),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({ field })
	})
})

describe('apply: an option value outside its set is refused before anything is written', () => {
	it.each([
		['takeOver', "'al'", 'al'],
		['notPermitted', "'decid'", 'decid'],
		['afterApply', "'x'", 'x'],
	])('%s given %s is refused and the document is unchanged', async (field, _name, value) => {
		const { document, update, report, groupIds, bayDesc } = await placedThenUpdated()
		const before = await bayDesc()
		const decisions = new Map(groupIds.map((groupId) => [groupId, 'accept' as const]))

		const refusal = await refusalFrom(
			document.transaction((tx) =>
				tx.lifecycle.apply({
					...update,
					report,
					resolution: invalidResolution({ decisions, [field]: value }),
				}),
			),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({ field })
		const after = await bayDesc()
		expect(after).toBe(before)
	})
})
