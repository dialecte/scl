import { numberedWith, splitNumber } from '../constraints/resolve-unique-value'
import { RENEWED_IDENTIFIERS } from './copy-ied.constants'

import type {
	CopiedIdentifier,
	NumberedValueParams,
	RenewIdentifiersParams,
	RenewedAttribute,
	RenewedIdentifier,
} from './renew-identifiers.types'

/**
 * The values a copied IED holds that must be unique in the whole project, renewed: a value naming the source IED follows
 * its rename, any other is numbered, and a value taken after the follow is numbered further. A free value is kept.
 */
export function renewIdentifiers(params: RenewIdentifiersParams): RenewedIdentifier[] {
	const { identifiers, rename } = params
	// the values written so far join those the project holds: two values of the copy never end up alike
	const taken = Object.fromEntries(
		RENEWED_IDENTIFIERS.map(({ attribute }) => [attribute, new Set(params.taken[attribute])]),
	) as Record<RenewedAttribute, Set<string>>
	return identifiers.flatMap(function renewOne(identifier): RenewedIdentifier[] {
		const followed = followedValue({ identifier, rename, deviceInstances: params.deviceInstances })
		const held = taken[identifier.attribute]
		const renewed = held.has(followed) ? numberedValue({ value: followed, held }) : followed
		if (renewed === identifier.value) return []
		held.add(renewed)
		return [{ ...identifier, renewed }]
	})
}

/** The value as the rename of its IED moves it, or as it is when it names no IED the rename touches. */
function followedValue(params: {
	identifier: CopiedIdentifier
	rename: RenewIdentifiersParams['rename']
	deviceInstances: RenewIdentifiersParams['deviceInstances']
}): string {
	const { identifier, rename, deviceInstances } = params
	const { value } = identifier
	if (!value.startsWith(rename.from)) return value
	const rest = value.slice(rename.from.length)
	const names = [...deviceInstances].some((instance) => rest.startsWith(`${instance}/`))
	return names ? `${rename.to}${rest}` : value
}

/** The first `value_<n>` the project does not hold, a value already ending with a number going on from it. */
function numberedValue(params: NumberedValueParams): string {
	const { value, held } = params
	const split = splitNumber(value)
	let next = split.next
	while (held.has(numberedWith({ stem: split.stem, number: next }))) next += 1
	return numberedWith({ stem: split.stem, number: next })
}
