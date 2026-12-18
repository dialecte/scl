import {
	invalidResolution,
	placedThenUpdated,
	refusalFrom,
} from './__tests__/resolution-values-steps'

import { describe, expect, it } from 'vitest'

/** Mapping values that were read as a creation, or crashed, at base: each is refused now. */
const invalidMappings: [string, unknown][] = [
	['{ exist: V1 }', { exist: { tagName: 'Bay', id: 'bay-1' } }],
	['a string', 'create'],
	['null', null],
	['a plain object', {}],
	['{ existing } without an id', { existing: { tagName: 'Bay' } }],
	['{ existing: null }', { existing: null }],
	['{ create } holding a number as its name', { create: { name: 1 } }],
]

describe('report: a mapping value its choice does not take is refused up front', () => {
	it.each(invalidMappings)('the mapping %s is refused', async (_name, value) => {
		const { document, update } = await placedThenUpdated()

		const refusal = await refusalFrom(
			document.query.lifecycle.report({
				...update,
				resolution: invalidResolution({ mappings: new Map([['bay-1', value]]) }),
			}),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({ field: 'mappings', key: 'bay-1' })
	})

	it('mappings given as a plain object instead of a map are refused', async () => {
		const { document, update } = await placedThenUpdated()

		const refusal = await refusalFrom(
			document.query.lifecycle.report({
				...update,
				resolution: invalidResolution({ mappings: {} }),
			}),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({ field: 'mappings' })
	})
})

describe('report: a field name a resolution does not have is refused', () => {
	it('decision, for decisions, is refused and the known field names are listed', async () => {
		const { document, update } = await placedThenUpdated()

		const refusal = await refusalFrom(
			document.query.lifecycle.report({
				...update,
				resolution: invalidResolution({ decision: new Map() }),
			}),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({
			field: 'decision',
			allowed: expect.arrayContaining(['decisions', 'mappings', 'takeOver']),
		})
	})
})

describe('report: a resolution that is not an object is refused', () => {
	it.each([
		['a string', 'x'],
		['a number', 1],
		['a list', []],
	])('a resolution given as %s is refused', async (_name, value) => {
		const { document, update } = await placedThenUpdated()

		const refusal = await refusalFrom(
			document.query.lifecycle.report({ ...update, resolution: invalidResolution(value) }),
		)

		expect(refusal.key).toBe('RESOLUTION_VALUE_INVALID')
		expect(refusal.meta).toMatchObject({ field: 'resolution' })
	})
})
