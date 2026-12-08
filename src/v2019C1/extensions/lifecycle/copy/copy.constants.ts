import { PLACED_FUNCTION_TAGS } from '@/v2019C1/extensions/lifecycle/layers/function/placed-function-tag.constants'

import type { Scl } from '@/v2019C1/config'
import type { StructureLanding } from '@/v2019C1/extensions/lifecycle/layers/topology/landed-levels.types'

/**
 * The elements a copy starts from, per verb: a function (fsd: a Function or a SubFunction, the tags of the function
 * family the definition derives), an Application with the functions it composes (asd), an IED (ied).
 * Policy, not definition: the product copies the unit its functions travel with, or a device; a substation is not copied by this operation.
 */
export const COPY_ROOT_TAGS_BY_VERB = {
	fsd: PLACED_FUNCTION_TAGS,
	asd: ['Application'],
	ied: ['IED'],
} as const satisfies Record<string, readonly Scl.ElementsOf[]>

/** No level of the source landed on one of the structure: a copy names the levels it names, where they are. */
export const NO_LEVEL_LANDED: StructureLanding = { levels: [], redirects: [] }

/** The tags of the roots a copy is made of: what it holds is the copy, what applies to it outside them a satellite. */
export const COPY_ROOT_TAGS: ReadonlySet<string> = new Set([
	...COPY_ROOT_TAGS_BY_VERB.fsd,
	...COPY_ROOT_TAGS_BY_VERB.asd,
])

/** The id of a group keeping a copy's references, before its family: `outside-references:source-signal`. */
export const COPY_REFERENCE_GROUP_PREFIX = 'outside-references:'
