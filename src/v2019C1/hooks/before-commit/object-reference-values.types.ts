import type { AnyRawRecord } from '@dialecte/core'

/** A record of the transaction as it was first seen in it (as created, or before its first update) and as it is left. */
export type FirstAndLast = { first: AnyRawRecord; last: AnyRawRecord }

/** An element whose names may move object reference values, with the records above it now, from its IED down. */
export type NamedElement = FirstAndLast & { ancestry: readonly AnyRawRecord[] }
