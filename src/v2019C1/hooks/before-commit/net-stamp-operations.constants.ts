import { TUPLE_REFERENCE_PAIRS, UUID_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'

/**
 * The uuid attributes a referrer holds beside the names it gives (`lnUuid`, `srcCBUuid`...), by the tag of the referrer,
 * as the reference registry names them: filling one in where there was none is no change of what the IED holds.
 */
export const REFERENCE_UUID_ATTRIBUTES: ReadonlyMap<
	string,
	ReadonlySet<string>
> = collectReferenceUuidAttributes()

function collectReferenceUuidAttributes(): Map<string, Set<string>> {
	const byTag = new Map<string, Set<string>>()
	const pairs: Record<string, readonly { attribute: { uuid: string } }[]> = {
		...UUID_REFERENCE_PAIRS,
	}
	for (const [tagName, referencePairs] of [
		...Object.entries(pairs),
		...Object.entries(
			TUPLE_REFERENCE_PAIRS as Record<string, readonly { attribute: { uuid: string } }[]>,
		),
	]) {
		const attributes = byTag.get(tagName) ?? new Set<string>()
		for (const pair of referencePairs) attributes.add(pair.attribute.uuid)
		byTag.set(tagName, attributes)
	}
	return byTag
}
