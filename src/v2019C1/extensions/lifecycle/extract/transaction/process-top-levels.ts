import { PROCESS_ROOT_TAG_SET } from '@/v2019C1/constants/element-tags.constants'

import type { ProcessTopLevel } from './process-top-levels.types'
import type { Scl } from '@/v2019C1/config'

/** The top levels of a process part: those of its roots that are a substation, a line or a process, in document order. */
export function readProcessTopLevels(params: {
	roots: readonly Scl.Ref<Scl.ElementsOf>[]
}): ProcessTopLevel[] {
	return params.roots.filter(isProcessTopLevel)
}

function isProcessTopLevel(ref: Scl.Ref<Scl.ElementsOf>): ref is ProcessTopLevel {
	return PROCESS_ROOT_TAG_SET.has(ref.tagName)
}
