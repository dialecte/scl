import type {
	BoundLogicalNodeTypes,
	NotPermittedRule,
} from '@/v2019C1/extensions/lifecycle/contract.types'

/** A bound logical node takes the type the template gives it, unless the consumer keeps its own. */
export const DEFAULT_BOUND_LOGICAL_NODE_TYPES: BoundLogicalNodeTypes = 'follow'

/** A project edit of a part only the device may change is overwritten by the device file's, and said so. */
export const DEFAULT_NOT_PERMITTED: NotPermittedRule = 'apply'
