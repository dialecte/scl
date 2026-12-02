import type { DecisionGroup, DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** What `groupNodes` takes. */
export type GroupNodesParams = {
	group: DecisionGroup
	/** Which of the group's nodes are wanted. */
	wanted: (node: DiffNode) => boolean
	/** Nodes decided in a group of their own besides the ones the walk already leaves: never descended into. */
	apart?: ReadonlySet<DiffNode>
}

/** What `nodesBelow` takes. */
export type NodesBelowParams = Omit<GroupNodesParams, 'group'> & { node: DiffNode }
