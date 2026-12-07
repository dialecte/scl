import { attributeOf } from './supervisions'

import type { IedNode } from './ied-section.types'
import type {
	TypeMember,
	ValueTypes,
} from '@/v2019C1/extensions/data-model/query/read-value-types.types'

// dialecte-allow shared-export-changed: used by the verbs in the transaction folder, as the other dataflow queries are
/**
 * The data attribute of a data object in the type of a logical node: the member `attribute` of the type the member
 * `object` of the logical node's type names; `undefined` when the logical node has no type or the type lacks either.
 */
export function typeMemberOf(params: {
	types: ValueTypes
	node: IedNode<'LN' | 'LN0'>
	object: string
	attribute: string
}): TypeMember | undefined {
	const { types, node, object, attribute } = params
	const lnType = attributeOf({ record: node.record, name: 'lnType' })
	const objectType = lnType && types.membersById.get(lnType)?.get(object)?.type
	return objectType ? types.membersById.get(objectType)?.get(attribute) : undefined
}
