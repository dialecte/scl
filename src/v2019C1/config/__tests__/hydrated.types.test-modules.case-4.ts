import { expectTypeOf } from 'vitest'

import type { Scl } from '../hydrated.types'
import type { LocalDocument } from './hydrated.types.test-modules.types'

declare const ref: Scl.Ref<'LNode'>

/** A function typed with the local document, which `compare` (a module verb) also takes: the self-reference. */
export async function useDocument(doc: LocalDocument) {
	const compared = await doc.query.cmp.compare({ other: doc, ref })
	expectTypeOf(compared).toBeString()
	expectTypeOf(compared).not.toBeAny()
}
