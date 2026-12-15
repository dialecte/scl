import { expectTypeOf } from 'vitest'

import type { Scl } from '../hydrated.types'
import type { LocalDocument, LocalTransaction } from './hydrated.types.test-modules.types'

declare const ref: Scl.Ref<'LNode'>
declare const doc: LocalDocument

/** A local transaction verb's `tx` sees the query and transaction groups of every module. */
export async function probe(tx: LocalTransaction) {
	const described = await tx.labels.describe({ ref })
	expectTypeOf(described).toBeString()
	expectTypeOf(described).not.toBeAny()
	const relabelled = await tx.labels.relabel({ refs: [ref] })
	expectTypeOf(relabelled).toBeNumber()
	expectTypeOf(relabelled).not.toBeAny()

	expectTypeOf(tx.info.of).not.toBeAny()
	const info = await tx.info.of(ref)
	expectTypeOf(info.title).toBeString()
	expectTypeOf(tx.lifecycle.apply).toBeFunction()
}

/** The same groups inside `doc.transaction`. */
export async function inTransaction() {
	await doc.transaction(async function inside(tx) {
		const described = await tx.labels.describe({ ref })
		expectTypeOf(described).toBeString()
		const relabelled = await tx.labels.relabel({ refs: [ref] })
		expectTypeOf(relabelled).toBeNumber()
	})
}
