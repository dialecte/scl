import type {
	CountAddedParams,
	PruneNodeParams,
	PrunedNodeParams,
	WithoutAddedParams,
	WithoutLeftOutParams,
} from './prune-left-out.types'
import type {
	DiffNode,
	DiffSummary,
	InstanceDiff,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * A first placement's diff without the source records the placement does not write (`leaveOut`, a reference cut): no
 * node for them in its tree, no group they are the primary of, none in a group or its companions, and the summary
 * counting what is written. Pure. (`leftOutRefIds` reads the ids a consumer's decisions leave out of a report already
 * made, `referenceAttributesLeftOut` the attributes a node hides: neither drops nodes from a diff.)
 */
export function withoutLeftOut(params: WithoutLeftOutParams): InstanceDiff {
	const { instanceDiff } = params
	const leaveOut = params.leaveOut
	if (!leaveOut || leaveOut.size === 0) return instanceDiff
	const dropped = countAdded({ node: instanceDiff.root, leaveOut, below: false })
	// each node of the tree is pruned once: a group's primary or companion found in it is that pruned node, one outside
	// it (an input cleared with the data it names) is pruned as a copy
	const pruned = new Map<DiffNode, DiffNode>()
	const root = prunedNode({ node: instanceDiff.root, leaveOut, pruned })
	return {
		...instanceDiff,
		root,
		// a group whose primary is left out is no change the placement makes
		groups: instanceDiff.groups
			.filter((group) => !isLeftOut({ node: group.primary, leaveOut }))
			.map((group) => ({
				...group,
				primary: prunedOf({ node: group.primary, leaveOut, pruned }),
				companions: group.companions
					.filter((companion) => !isLeftOut({ node: companion, leaveOut }))
					.map((companion) => prunedOf({ node: companion, leaveOut, pruned })),
			})),
		summary: withoutAdded({ summary: instanceDiff.summary, dropped }),
	}
}

/** The pruned node of `node` when the prune of the tree made one, else `node` pruned as a copy. */
function prunedOf(params: PrunedNodeParams & { pruned: Map<DiffNode, DiffNode> }): DiffNode {
	return (
		params.pruned.get(params.node) ?? prunedNode({ node: params.node, leaveOut: params.leaveOut })
	)
}

/** A node without the children the placement leaves out, at any depth; `pruned` (when given) records each original -> its pruned node. */
function prunedNode(params: PrunedNodeParams): DiffNode {
	const { node, leaveOut, pruned } = params
	const children = node.children
		.filter((child) => !isLeftOut({ node: child, leaveOut }))
		.map((child) => prunedNode({ node: child, leaveOut, pruned }))
	const result = { ...node, children }
	// dialecte-allow argument-mutation: the walk's accumulator of the one prune, original node -> pruned node
	pruned?.set(node, result)
	return result
}

/** The added nodes a prune drops: those left out and everything below them. */
function countAdded(params: CountAddedParams): number {
	const { node, leaveOut } = params
	const dropped = params.below || isLeftOut({ node, leaveOut })
	const own = dropped && node.change === 'added' ? 1 : 0
	return node.children.reduce(
		(sum, child) => sum + countAdded({ node: child, leaveOut, below: dropped }),
		own,
	)
}

/** A summary with the dropped additions taken off. */
function withoutAdded(params: WithoutAddedParams): DiffSummary {
	return { ...params.summary, added: params.summary.added - params.dropped }
}

/** Whether a node is of a source record the placement leaves out. */
function isLeftOut(params: PruneNodeParams): boolean {
	return params.leaveOut.has(params.node.sourceRef?.id ?? '')
}
