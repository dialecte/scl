import { describeCandidate } from './describe-mapping'

import { toRef } from '@dialecte/core/helpers'

import type { DescribeMatchMappingParams } from './describe-match-mapping.types'
import type { DecisionMapping, ReportMapping } from './mapping.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	KeyPairings,
	NameMatchOffer,
} from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { AnyRefOrRecord } from '@dialecte/core'
import type * as Core from '@dialecte/core'

/** The match mappings of what the key pass of a walk paired by name, for the instance it walked: none when it made none. */
export async function describeKeyPassMatches(
	query: Core.Query<Config>,
	params: { keyPairings: KeyPairings | undefined; placedFor: AnyRefOrRecord | undefined },
): Promise<ReportMapping[]> {
	const { keyPairings, placedFor } = params
	if (!placedFor || !keyPairings?.nameMatches) return []
	return describeMatchMappings(query, {
		offers: [...keyPairings.nameMatches.values()],
		placedFor,
	})
}

/** The match mappings of the offers the key pass made for one instance. */
export async function describeMatchMappings(
	query: Core.Query<Config>,
	params: { offers: readonly NameMatchOffer[]; placedFor: AnyRefOrRecord },
): Promise<ReportMapping[]> {
	const mappings: ReportMapping[] = []
	for (const offer of params.offers) {
		const mapping = await describeMatchMapping(query, { offer, placedFor: params.placedFor })
		mappings.push(mapping)
	}
	return mappings
}

/**
 * What the report says about an element a newer template adds that the project already holds by name: a `match`
 * mapping, `<instance id>::<source id>`, listing the project's elements it may be paired with. One candidate is the
 * default (`existing`); several, none (`ambiguous`), left to the consumer; a declined one reads `create`.
 */
export async function describeMatchMapping(
	query: Core.Query<Config>,
	params: DescribeMatchMappingParams,
): Promise<ReportMapping> {
	const { offer, placedFor } = params
	const candidates = []
	for (const candidate of offer.candidates) {
		const described = await describeCandidate(query, toRef(candidate) as Scl.Ref<Scl.ElementsOf>)
		candidates.push(described)
	}
	const decided: DecisionMapping | undefined = offer.paired
		? { existing: toRef(offer.paired) as Scl.Ref<Scl.ElementsOf> }
		: offer.declined
			? { create: {} }
			: undefined
	return {
		id: `${offer.placedForId}::${offer.sourceId}`,
		sourceId: offer.sourceId,
		placedFor,
		tagName: offer.tagName,
		kind: 'match',
		reason: 'name',
		ambiguous: offer.ambiguous,
		locked: false,
		canCreate: true,
		candidates,
		...(decided ? { mapping: decided } : {}),
	}
}
