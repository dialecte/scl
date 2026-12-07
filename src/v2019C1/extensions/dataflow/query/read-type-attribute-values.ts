import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { readAttribute } from '@/v2019C1/helpers'

import type { ReadTypeAttributeValuesParams } from './read-type-attribute-values.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

// dialecte-allow shared-export-changed: read by the lifecycle's type default warnings, the dataflow's free supervisions and the commit guard's revisions alike
/**
 * The default values (`Val`) the type of each logical node gives to a data attribute of one of its data objects (the
 * supervision reference `setSrcRef`, the name plate's `paramRev`), by the logical node's id: a type is shared, so each value is read once and given to every logical node
 * of the type. A logical node whose type gives none is absent. Reads the template's types once, and the values of the
 * defaults found.
 */
export async function readTypeAttributeValues(
	query: Core.Query<Config>,
	params: ReadTypeAttributeValuesParams,
): Promise<ReadonlyMap<string, readonly Core.AnyTrackedRecord[]>> {
	const { nodes, attribute: attributeName } = params
	if (nodes.length === 0) return new Map()
	const { membersById } = params.types ?? (await readValueTypes(query))
	const attributeOfEach = nodes.map(({ record, dataObject }) => {
		const lnType = readAttribute({ record, name: 'lnType', defaults: 'none' })
		const dataObjectType = lnType && membersById.get(lnType)?.get(dataObject)?.type
		return dataObjectType ? membersById.get(dataObjectType)?.get(attributeName)?.record : undefined
	})
	const attributes = new Map<string, Core.AnyRawRecord>()
	for (const attribute of attributeOfEach) if (attribute) attributes.set(attribute.id, attribute)
	const found = [...attributes.values()]
	const valuesOfEach = await query.any.getChildrenOfEach(found, { tagName: 'Val' })
	const valuesByAttribute = new Map(
		found.map((attribute, index) => [attribute.id, valuesOfEach[index] ?? []]),
	)
	return new Map(
		nodes.flatMap(({ record }, index) => {
			const attribute = attributeOfEach[index]
			const values = attribute && valuesByAttribute.get(attribute.id)
			return values && values.length > 0 ? [[record.id, values] as const] : []
		}),
	)
}
