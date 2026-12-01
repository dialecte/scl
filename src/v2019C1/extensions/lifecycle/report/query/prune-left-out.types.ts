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

export type CountAddedParams = PruneNodeParams & {
	/** The node sits below one left out: it goes with it. */
	below: boolean
}

export type WithoutAddedParams = {
	summary: DiffSummary
	/** The additions the prune drops. */
	dropped: number
}
