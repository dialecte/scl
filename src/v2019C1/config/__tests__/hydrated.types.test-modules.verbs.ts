import type { Scl } from '../hydrated.types'
import type {
	LocalDocument,
	LocalQuery,
	LocalTransaction,
} from './hydrated.types.test-modules.types'

/** Reads a dialecte group of the SCL built-ins: `info.of`. */
export async function describe(
	query: LocalQuery,
	params: { ref: Scl.Ref<'LNode'> },
): Promise<string> {
	const { title } = await query.info.of(params.ref)
	return `LNode ${title}`
}

/** Calls a local verb and a core verb; the answer is inferred. */
export async function describeAll(query: LocalQuery, params: { refs: Scl.Ref<'LNode'>[] }) {
	const lines = await Promise.all(
		params.refs.map(function describeRef(ref) {
			return query.labels.describe({ ref })
		}),
	)
	const root = await query.getRoot()
	return { lines, root: root.id }
}

/** Calls a local query verb through the transaction. */
export async function relabel(
	tx: LocalTransaction,
	params: { refs: Scl.Ref<'LNode'>[] },
): Promise<number> {
	const { lines } = await tx.ports.describeAll(params)
	return lines.length
}

/** Takes a document of the same modules: the self-reference. */
export async function compare(
	query: LocalQuery,
	params: { other: LocalDocument; ref: Scl.Ref<'LNode'> },
) {
	const other = await params.other.query.labels.describe({ ref: params.ref })
	const own = await query.labels.describe({ ref: params.ref })
	return own === other ? own : other
}
