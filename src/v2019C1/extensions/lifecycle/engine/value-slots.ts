import { OBJECT_REFERENCE_BASIC_TYPE } from './value-holder-rules.constants'
import { childContextOf } from './value-ownership'

import { LNODE_TYPE_ATTRIBUTE } from '@/v2019C1/extensions/data-model/query/data-types.constants'
import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { readAttribute, readValueImport } from '@/v2019C1/helpers'

import type { TypeContext } from './value-ownership.types'
import type {
	SlotSet,
	SlotsOfParams,
	SlotsUnderParams,
	ValueSlot,
	ValueSlots,
} from './value-slots.types'

/**
 * Every `DOI` / `SDI` of a tree with the data attributes the type it leads to lets it hold: what the project may set of
 * each, and its type defaults: what a value holder left out stands for. Read from the types, once, no store read.
 */
export function slotsUnder(params: SlotsUnderParams): ValueSlots {
	return new Map(slotEntriesUnder(params))
}

function slotEntriesUnder(params: SlotsUnderParams): [string, SlotSet][] {
	const { node, types } = params
	const lnType = readAttribute({ record: node, name: LNODE_TYPE_ATTRIBUTE, defaults: 'none' })
	const opensObject =
		!lnType &&
		params.context !== undefined &&
		(node.tagName === VALUE_TAGS.object || node.tagName === VALUE_TAGS.subInstance)
	const context: TypeContext | undefined = lnType
		? { kind: 'logical-node', id: lnType }
		: opensObject && params.context
			? childContextOf({ node, context: params.context, types })
			: params.context
	const own: [string, SlotSet][] =
		opensObject && context ? [[node.id, slotsOf({ typeId: context.id, types })]] : []
	return [
		...own,
		...node.tree.flatMap((child) => slotEntriesUnder({ node: child, context, types })),
	]
}

/** The data attributes of a type, by name. */
export function slotsOf(params: SlotsOfParams): SlotSet {
	const { typeId, types } = params
	const byName = new Map(
		[...(types.membersById.get(typeId) ?? [])]
			.filter(([, member]) => !member.continuesObject)
			.map(([name, member]): [string, ValueSlot] => {
				const imported = readValueImport({ instance: member.record, dataAttribute: undefined })
				return [
					name,
					{
						valKind: member.definition.valKind,
						imported,
						objectReference: member.definition.bType === OBJECT_REFERENCE_BASIC_TYPE,
						defaults: types.defaults.get(member.record.id) ?? [],
					},
				]
			}),
	)
	return { typeId, byName }
}
