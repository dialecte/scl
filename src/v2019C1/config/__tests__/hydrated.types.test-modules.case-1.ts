import { expectTypeOf } from 'vitest'

import type { Scl } from '../hydrated.types'
import type { LocalQuery } from './hydrated.types.test-modules.types'

declare const ref: Scl.Ref<'LNode'>

/** A local verb's query holds core verbs, the SCL groups and the local modules, typed. */
export async function probe(query: LocalQuery) {
	const root = await query.getRoot()
	expectTypeOf(root.id).toBeString()

	const info = await query.info.of(ref)
	expectTypeOf(info).not.toBeAny()
	expectTypeOf(info.title).toBeString()

	const described = await query.labels.describe({ ref })
	expectTypeOf(described).toBeString()
	const all = await query.ports.describeAll({ refs: [] })
	expectTypeOf(all).toEqualTypeOf<{ lines: string[]; root: string }>()
}
