import { DEFAULT_BOUND_LOGICAL_NODE_TYPES, DEFAULT_NOT_PERMITTED } from './diff-policy.constants'

import type { DiffPolicy } from './diff-policy.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CopySource } from '@/v2019C1/extensions/lifecycle/copy/copy.types'

/** The diff policy a `Resolution` states, defaults applied: resolved once per report, never per walk. */
export function readDiffPolicy(params: {
	resolution?: Resolution
	/** A copy, and the document it reads (see `DiffPolicy.copySource`). Default: no copy. */
	copySource?: CopySource
}): DiffPolicy {
	const { resolution, copySource } = params
	return {
		boundLogicalNodeTypes: resolution?.boundLogicalNodeTypes ?? DEFAULT_BOUND_LOGICAL_NODE_TYPES,
		consumerManagedTags: new Set(resolution?.consumerManagedTags),
		takeOver: resolution?.takeOver ?? [],
		notPermitted: resolution?.notPermitted ?? DEFAULT_NOT_PERMITTED,
		keep: resolution?.keep ?? [],
		...(resolution?.supervision ? { supervision: resolution.supervision } : {}),
		...(copySource ? { copySource } : {}),
	}
}
