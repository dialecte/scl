import type { Scl } from '../hydrated.types'
import type { LocalQuery } from './hydrated.types.test-modules.types'

declare const bay: Scl.Ref<'Bay'>

/** A Bay ref to an LNode verb and a group no module adds are type errors. */
export async function probe(query: LocalQuery) {
	// @ts-expect-error a Bay ref to an LNode verb
	await query.labels.describe({ ref: bay })
	// @ts-expect-error a group no module adds
	await query.nope.x()
}
