import type { AnyTreeRecord } from '@dialecte/core'

/** What a tree offers to find the element a reference names: its elements by `uuid`, its logical nodes by their names. */
export type TargetIndex = {
	byUuid: ReadonlyMap<string, AnyTreeRecord>
	/** Logical nodes (`LN`, `LN0`) by their address in the tree: `ldInst`, `prefix`, `lnClass`, `lnInst`. */
	byLogicalNodeNames: ReadonlyMap<string, AnyTreeRecord>
}

export type PairByTargetParams = {
	sourceChild: AnyTreeRecord
	/** The instance siblings of the source child's tag still free to pair. */
	candidates: readonly AnyTreeRecord[]
	sourceTargets: TargetIndex
	instanceTargets: TargetIndex
	/** The instance element each source element of the leg landed on so far (source record id, instance record id). */
	matches: ReadonlyMap<string, string>
}
