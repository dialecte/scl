import type { GroupNodesParams, NodesBelowParams } from './group-nodes.types'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * The nodes of a group that `wanted` picks: its primary and companions and what they hold, not descending into a node
 * decided in a group of its own (`target-only`, one waiting for a decision, or one of `apart`).
 */
export function groupNodes(params: GroupNodesParams): DiffNode[] {
	const { group, wanted, apart } = params
	return [group.primary, ...group.companions].flatMap((node) => nodesBelow({ node, wanted, apart }))
}

/** The nodes `wanted` picks among a node and what it holds, not descending into a node decided apart. */
function nodesBelow(params: NodesBelowParams): DiffNode[] {
	const { node, wanted, apart } = params
	const own = wanted(node) ? [node] : []
	const held = node.children
		.filter(
			(child) => child.change !== 'target-only' && !child.requiresDecision && !apart?.has(child),
		)
		.flatMap((child) => nodesBelow({ node: child, wanted, apart }))
	return [...own, ...held]
}
