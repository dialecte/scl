import { toRawRecord } from '@dialecte/core/helpers'

import {
	SUPERVISION_KINDS,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '@/v2019C1/extensions/dataflow/constants/supervision.constants'
import { readTypeAttributeValues } from '@/v2019C1/extensions/dataflow/query/read-type-attribute-values'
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
		return kind && lnType ? [{ kind, ln }] : []
	})
	if (supervising.length === 0) return []
	const valuesByNode = await readTypeAttributeValues(query, {
		nodes: supervising.map(({ kind, ln }) => ({ record: ln, dataObject: kind.dataObject })),
		attribute: SUPERVISION_REFERENCE_ATTRIBUTE,
	})
	const values = new Map<string, Core.AnyTrackedRecord>()
	for (const ofNode of valuesByNode.values())
		for (const value of ofNode) values.set(value.id, value)
	return [...values.values()].flatMap(function toldWhenNaming(value): ExtractWarning[] {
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
