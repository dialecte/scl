import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'

import type { TupleReferencePair } from '@/v2019C1/constants/reference-pairs.types'

/**
 * The tuple pairs that name a control block from within a connection: the pair carries a `controlBlock` role and the
 * IED it names is an attribute of the referrer's parent (`ConnectedAP`), as a `GSE` / `SMV` does; an `ExtRef` names its
 * IED on itself and sits in a subscriber, not in a connection.
 */
const CONNECTION_CONTROL_BLOCK_PAIRS: readonly (readonly [string, TupleReferencePair])[] =
	Object.entries(
		TUPLE_REFERENCE_PAIRS as Readonly<Record<string, readonly TupleReferencePair[]>>,
	).flatMap(([tagName, pairs]) =>
		pairs
			.filter(
				(pair) => pair.tuple.controlBlock !== undefined && 'parentAttribute' in pair.tuple.ied,
			)
			.map((pair) => [tagName, pair] as const),
	)

/** The elements of a connection that name a control block. */
export const CONTROL_BLOCK_REFERRER_TAGS: ReadonlySet<string> = new Set(
	CONNECTION_CONTROL_BLOCK_PAIRS.map(([tagName]) => tagName),
)

/** The control blocks a connection's referrers name. */
export const CONNECTION_CONTROL_BLOCK_TAGS: ReadonlySet<string> = new Set(
	CONNECTION_CONTROL_BLOCK_PAIRS.flatMap(([, pair]) => pair.target),
)

/** The ancestors read of a referrer and of a control block: its connection, its logical device. */
export const ADDRESS_ANCESTOR_TAGS: ReadonlySet<string> = new Set(['ConnectedAP', 'LDevice'])
