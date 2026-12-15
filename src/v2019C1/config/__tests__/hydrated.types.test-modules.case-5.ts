import { LOCAL_MODULES } from './hydrated.types.test-modules.constants'

import { expectTypeOf } from 'vitest'

import type { Scl } from '../hydrated.types'
import type { LocalDocument } from './hydrated.types.test-modules.types'

declare const handed: Scl.Document

/** A module added later. */
async function one(): Promise<number> {
	return 1
}
const MORE_MODULES = { more: { query: { one } } }

/** `extend` chained twice: assignable to the local document with no cast, the later module typed. */
export async function chained() {
	const first = handed.extend(LOCAL_MODULES)
	const again = first.extend(MORE_MODULES)
	expectTypeOf(again).toExtend<LocalDocument>()
	const answer = await again.query.ports.describeAll({ refs: [] })
	expectTypeOf(answer).not.toBeAny()
	expectTypeOf(answer.root).toBeString()
}
