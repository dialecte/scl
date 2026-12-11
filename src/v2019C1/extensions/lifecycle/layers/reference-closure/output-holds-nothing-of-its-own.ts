import { OUTPUT_SOURCE_ATTRIBUTES } from './reference-closure.constants'

import { LINEAGE } from '@/v2019C1/extensions/lifecycle/constraints/classify-attribute.constants'
import { holdsNothingBut } from '@/v2019C1/helpers/pruned-when-empty'

import type { Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Whether an output (`ExtCtrl`) holds nothing of its own once the signal it controls goes: no child, no text, and every
 * attribute names that signal (`OUTPUT_SOURCE_ATTRIBUTES`) or is its identity (`LINEAGE`). Such an output is no later
 * binding (no internal address) and tells nothing: a cut leaves it out rather than write it bare. Unlike a data
 * instance's `holdsNothingElse` (its naming kept), here only the signal and the identity may stay.
 */
export function outputHoldsNothingOfItsOwn(params: { record: Core.AnyRawRecord }): boolean {
	const { record } = params
	return (
		holdsNothingBut({ record: record as Scl.RawRecord<Scl.ElementsOf>, gone: new Set() }) &&
		record.attributes.every(function isSignalOrIdentity({ name }) {
			return OUTPUT_SOURCE_ATTRIBUTES.includes(name) || LINEAGE.has(name)
		})
	)
}
