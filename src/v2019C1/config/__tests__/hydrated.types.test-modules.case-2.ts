import { LOCAL_MODULES } from './hydrated.types.test-modules.constants'

import { expectTypeOf } from 'vitest'

import type { Scl } from '../hydrated.types'

declare const handed: Scl.Document
declare const ref: Scl.Ref<'LNode'>

/** `describeAll` through `doc.extend(LOCAL_MODULES)`: its params and its inferred answer, not any. */
export async function callSite() {
	const doc = handed.extend(LOCAL_MODULES)
	const answer = await doc.query.ports.describeAll({ refs: [ref] })
	expectTypeOf(answer).not.toBeAny()
	expectTypeOf(answer).toEqualTypeOf<{ lines: string[]; root: string }>()
	expectTypeOf(doc.query.ports.describeAll)
		.parameter(0)
		.toEqualTypeOf<{ refs: Scl.Ref<'LNode'>[] }>()
}
