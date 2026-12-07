import type { IedNode } from './ied-section.types'
import type { ValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types.types'

/** The data attribute looked up in the type of a logical node: the member `attribute` of the type its member `object` names. */
export type TypeMemberOfParams = {
	types: ValueTypes
	node: IedNode<'LN' | 'LN0'>
	object: string
	attribute: string
}
