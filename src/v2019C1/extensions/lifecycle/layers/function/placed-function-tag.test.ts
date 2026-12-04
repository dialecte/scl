import { placedFunctionTag } from './placed-function-tag'
import { PLACED_FUNCTION_TAGS } from './placed-function-tag.constants'

import { describe, expect, it } from 'vitest'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

// A function and a subfunction are one content model told apart by their parents: the family is derived from the
// definition, and a parent admits at most one member of it.
describe('the function family and the tag a function takes under a parent', () => {
	it('is a Function and a SubFunction, the Function first', () => {
		expect(PLACED_FUNCTION_TAGS).toEqual(['Function', 'SubFunction'])
	})

	it('is admitted by no parent twice: the parent lists of its members do not overlap', () => {
		const parentLists = PLACED_FUNCTION_TAGS.map(
			(tag) => SCL_DIALECTE_CONFIG.parents[tag] as readonly string[],
		)
		const everyParent = parentLists.flat()
		expect(new Set(everyParent).size).toBe(everyParent.length)
	})

	const cases = [
		{ parent: 'Substation', placed: 'Function' },
		{ parent: 'VoltageLevel', placed: 'Function' },
		{ parent: 'Bay', placed: 'Function' },
		{ parent: 'Line', placed: 'Function' },
		{ parent: 'Process', placed: 'Function' },
		{ parent: 'Function', placed: 'SubFunction' },
		{ parent: 'SubFunction', placed: 'SubFunction' },
	] as const

	it.each(cases)('places a function under a $parent as a $placed', ({ parent, placed }) => {
		expect(placedFunctionTag({ tagName: parent })).toBe(placed)
	})
})
