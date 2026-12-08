import { PARAMETER_REVISION } from '@/v2019C1/extensions/dataflow/constants/supervision.constants'

import type { RevisionLevel } from './param-rev-operations.types'

/** The levels of a name plate revision below a logical node, top down: data object, data attribute, value. */
export const REVISION_LEVELS: readonly RevisionLevel[] = [
	{ tagName: 'DOI', name: PARAMETER_REVISION.object },
	{ tagName: 'DAI', name: PARAMETER_REVISION.attribute },
	{ tagName: 'Val' },
]
