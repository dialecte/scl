import type {
	DiffNode,
	DiffSummary,
	InstanceDiff,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'

export type WithoutLeftOutParams = {
	instanceDiff: InstanceDiff
	/** The source record ids the placement does not write. */
	leaveOut: ReadonlySet<string> | undefined
}

/** A node of the diff and the source records the placement does not write. */
export type PruneNodeParams = {
	node: DiffNode
	leaveOut: ReadonlySet<string>
}

/** A node to prune; `pruned`, when given, records each original -> its pruned node. */
export type PrunedNodeParams = PruneNodeParams & {
	pruned?: Map<DiffNode, DiffNode>
}

/** A node pruned as the tree's own object when the prune of the tree made one, else as a copy. */
export type PrunedOfParams = PrunedNodeParams & {
	pruned: Map<DiffNode, DiffNode>
}

export type CountAddedParams = PruneNodeParams & {
	/** The node sits below one left out: it goes with it. */
	below: boolean
}

export type WithoutAddedParams = {
	summary: DiffSummary
	/** The additions the prune drops. */
	dropped: number
}
