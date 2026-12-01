import type {
	CountAddedParams,
	PruneNodeParams,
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
	const { instanceDiff, leaveOut } = params
	if (!leaveOut || leaveOut.size === 0) return instanceDiff
	const dropped = countAdded({ node: instanceDiff.root, leaveOut, below: false })
	return {
		...instanceDiff,
		root: prunedNode({ node: instanceDiff.root, leaveOut }),
		// a group whose primary is left out is no change the placement makes
		groups: instanceDiff.groups
			.filter((group) => !isLeftOut({ node: group.primary, leaveOut }))
			.map((group) => ({
				...group,
				primary: prunedNode({ node: group.primary, leaveOut }),
				companions: group.companions
					.filter((companion) => !isLeftOut({ node: companion, leaveOut }))
					.map((companion) => prunedNode({ node: companion, leaveOut })),
			})),
		summary: withoutAdded({ summary: instanceDiff.summary, dropped }),
	}
}

/** A node without the children the placement leaves out, at any depth. */
function prunedNode(params: PruneNodeParams): DiffNode {
	const { node, leaveOut } = params
	const children = node.children
		.filter((child) => !isLeftOut({ node: child, leaveOut }))
		.map((child) => prunedNode({ node: child, leaveOut }))
	return { ...node, children }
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
