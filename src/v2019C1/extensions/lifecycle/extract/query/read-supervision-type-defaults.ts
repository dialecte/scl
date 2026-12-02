import { toRawRecord } from '@dialecte/core/helpers'

import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import {
	SUPERVISION_KINDS,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '@/v2019C1/extensions/dataflow/constants/supervision.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { ReadSupervisionTypeDefaultsParams } from './read-supervision-type-defaults.types'
import type { Config } from '@/v2019C1/config'
import type { ExtractWarning } from '@/v2019C1/extensions/lifecycle/extract/transaction/extract.types'
import type * as Core from '@dialecte/core'

/**
 * The default values of the supervision reference (`setSrcRef`) the types of an IED's supervising logical nodes hold: a
 * type is shared, so a default is written as it is whoever uses the type, and told when it names anything
 * (`supervision-default-not-cleared`). The values of the logical nodes themselves are the instances, cut elsewhere.
 * Reads the IED's supervising logical nodes, the template's types once, and the values of the defaults found.
 */
export async function readSupervisionTypeDefaults(
	query: Core.Query<Config>,
	params: ReadSupervisionTypeDefaultsParams,
): Promise<ExtractWarning[]> {
	const [found] = await query.findDescendantsOfEach([params.iedRef], { collect: 'LN' })
	const supervising = (found?.LN ?? []).map(toRawRecord).flatMap((ln) => {
		const lnClass = readAttribute({ record: ln, name: 'lnClass', defaults: 'none' })
		const kind = SUPERVISION_KINDS.find((candidate) => candidate.lnClass === lnClass)
		const lnType = readAttribute({ record: ln, name: 'lnType', defaults: 'none' })
		return kind && lnType ? [{ kind, lnType }] : []
	})
	if (supervising.length === 0) return []
	const { membersById } = await readValueTypes(query)
	const attributes = new Map<string, Core.AnyRawRecord>()
	for (const { kind, lnType } of supervising) {
		const dataObjectType = membersById.get(lnType)?.get(kind.dataObject)?.type
		const attribute = dataObjectType
			? membersById.get(dataObjectType)?.get(SUPERVISION_REFERENCE_ATTRIBUTE)
			: undefined
		if (attribute) attributes.set(attribute.record.id, attribute.record)
	}
	const valuesOfEach = await query.any.getChildrenOfEach([...attributes.values()], {
		tagName: 'Val',
	})
	return valuesOfEach.flat().flatMap(function toldWhenNaming(value): ExtractWarning[] {
		const reference = value.value.trim()
		return reference === ''
			? []
			: [
					{
						code: 'supervision-default-not-cleared',
						source: { tagName: 'Val', id: value.id },
						reference,
					},
				]
	})
}
