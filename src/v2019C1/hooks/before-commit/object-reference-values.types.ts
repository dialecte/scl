import type { AnyRawRecord } from '@dialecte/core'

/** A record of the transaction as it was first seen in it (as created, or before its first update) and as it is left. */
export type FirstAndLast = { first: AnyRawRecord; last: AnyRawRecord }

/** An element whose names may move object reference values, with the records above it now, from its IED down. */
export type NamedElement = FirstAndLast & { ancestry: readonly AnyRawRecord[] }

/**
 * The names an object reference value gives an element: from its IED's name and its logical device's `inst`
 * (`P1LD0/...`), from its logical device's `ldName` when it has one (`BAY1_CTRL/...`), and from inside its IED (`@LD0/...`).
 */
export type ElementAddress = { byIed: string; byLdName?: string; relative: string }
