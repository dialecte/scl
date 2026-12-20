import { PLACED_FUNCTION_TAGS } from '@/v2019C1/extensions/lifecycle/layers/function/placed-function-tag.constants'
import { PLACEMENT_CUT_WARNING_CODES } from '@/v2019C1/extensions/lifecycle/layers/ied/placement-references.constants'

import type { Scl } from '@/v2019C1/config'
import type { ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ProcessReferenceFamily } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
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
	ssd: ['Bay'],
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

/**
 * The warning codes an IED copy's description tells (`describeIedCopy`): its reference cut, the blocks that cannot register
 * it, the addresses not carried, the ownership taken. The apply replaces these with the decided ones; the report's other
 * warnings stay.
 */
export const IED_COPY_DESCRIPTION_WARNING_CODES: readonly ReportWarning['code'][] = [
	...PLACEMENT_CUT_WARNING_CODES,
	'input-not-registered',
	'address-not-carried',
	'ied-ownership-taken',
]

/** Every family kept. */
const ACCEPT_EVERY_FAMILY = {
	'source-signal': 'accept',
	'control-signal': 'accept',
	'function-reference': 'accept',
	'terminal-node': 'accept',
} as const

/** The dataflow leaving what is copied is dropped; the references a copied element needs (a terminal, a function) are kept. */
const DROP_THE_DATAFLOW = {
	'source-signal': 'skip',
	'control-signal': 'skip',
	'function-reference': 'accept',
	'terminal-node': 'accept',
} as const

/**
 * What a copy suggests for each family of the references leaving it, per verb: kept (`accept`) or dropped (`skip`). A verb
 * has its row, or it does not compile. The consumer keeps the dropped links by accepting the group.
 */
export const COPY_REFERENCE_DEFAULTS_BY_VERB = {
	fsd: DROP_THE_DATAFLOW,
	asd: ACCEPT_EVERY_FAMILY,
	// an IED copy reads no process family (its references are the IED's own); the row only keeps the verbs of a copy whole
	ied: ACCEPT_EVERY_FAMILY,
	ssd: DROP_THE_DATAFLOW,
} as const satisfies Record<
	keyof typeof COPY_ROOT_TAGS_BY_VERB,
	Readonly<Record<ProcessReferenceFamily, 'accept' | 'skip'>>
>
