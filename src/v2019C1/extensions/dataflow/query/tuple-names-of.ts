import { TUPLE_ROLES } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.constants'

import type { TupleReferencePair } from '@/v2019C1/constants/reference-pairs.types'
import type { TupleTargetParts } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.types'

/**
 * The attributes a tuple reference names the element `parts` describe by, with the IED it names by an attribute: a part
 * the element leaves out (no prefix, no instance) is `undefined`, so writing it removes what the reference held.
 */
// dialecte-allow shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
export function tupleNamesOf(params: {
	pair: TupleReferencePair
	parts: TupleTargetParts
}): Record<string, string | undefined> {
	const { pair, parts } = params
	const { ied } = pair.tuple
	const names: Record<string, string | undefined> = {}
	if ('attribute' in ied) names[ied.attribute] = parts.ied
	for (const role of TUPLE_ROLES) {
		const attribute = pair.tuple[role]
		if (attribute) names[attribute] = parts[role] || undefined
	}
	return names
}
