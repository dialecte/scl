import { specifiedValueKind, valueKindOf } from './value-kind'

import { enumeratedValues } from '@dialecte/core/utils'
import { describe, expect, it } from 'vitest'

import { DEFINITION } from '@/v2019C1/definition'

import type { ValueKind } from './value-kind.types'

type Case = { value: string; expected: ValueKind | undefined }

describe('valueKindOf', () => {
	it.each(enumeratedValues(DEFINITION.DAI.attributes.details.valKind.type))(
		'a value of the schema (%s) → itself',
		(value) => {
			expect(valueKindOf({ value })).toBe(value)
		},
	)

	it.each<Case>([
		{ value: ' Set', expected: 'Set' },
		{ value: 'Set ', expected: 'Set' },
		{ value: '\tRO\n', expected: 'RO' },
	])('a padded value of the schema ($value) → its canonical spelling', ({ value, expected }) => {
		expect(valueKindOf({ value })).toBe(expected)
	})

	it.each<string>(['', ' ', 'set', 'S et', 'other', '\u00a0Set'])(
		'a value the schema refuses (%j) → none',
		(value) => {
			expect(valueKindOf({ value })).toBeUndefined()
		},
	)
})

describe('specifiedValueKind', () => {
	it.each<{ raw: string | undefined; expected: ReturnType<typeof specifiedValueKind> }>([
		{ raw: undefined, expected: {} },
		{ raw: 'RO', expected: { valKind: 'RO' } },
		{ raw: ' Set', expected: { valKind: 'Set' } },
		{ raw: 'other', expected: { valKindDropped: true } },
		{ raw: '', expected: { valKindDropped: true } },
		{ raw: '\u00a0Set', expected: { valKindDropped: true } },
	])('a specification naming $raw → $expected', ({ raw, expected }) => {
		expect(specifiedValueKind({ raw })).toStrictEqual(expected)
	})
})
