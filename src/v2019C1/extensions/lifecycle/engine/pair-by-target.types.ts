import type { AnyTreeRecord } from '@dialecte/core'

/** What a tree offers to find the element a reference names: its elements by `uuid`, its logical nodes by address. */
export type TargetIndex = {
	byUuid: ReadonlyMap<string, AnyTreeRecord>
	/** Logical nodes (`LN`, `LN0`) by their address: the `inst` of the logical device above, `prefix`, `lnClass`, `inst`. */
	byLogicalNodeAddress: ReadonlyMap<string, AnyTreeRecord>
}

/** The target indexes of the two sides a pass pairs: where each side's references find what they name. */
export type TargetIndexes = {
	source: TargetIndex
	instance: TargetIndex
}

/** What a reference of a tree names, read once: the element it names, how it names it, and what it names inside it. */
export type ReferenceFacts = {
	/** The record id of the element it names in its own tree, when the tree holds it. */
	targetId: string | undefined
	/** The names it gives its target, as one string. */
	names: string
	/** What it names inside its target (`doName`, `daName`, `fc`, ...), as one string. */
	path: string
}

/** Reads what the references of one side name (see `createReferenceReader`). */
export type ReferenceReader = (record: AnyTreeRecord) => ReferenceFacts | undefined

export type PairReferenceByTargetParams = {
	sourceChild: AnyTreeRecord
	/** The instance siblings of the source child's tag still free to pair, in order. */
	candidates: readonly AnyTreeRecord[]
	readers: { source: ReferenceReader; instance: ReferenceReader }
	/** The instance element each source element of the leg landed on so far (source record id, instance record id). */
	matches: ReadonlyMap<string, string>
}
