import type { RENEWED_IDENTIFIERS } from './copy-ied.constants'
import type { Scl } from '@/v2019C1/config'

/** An attribute whose value is unique in the whole project, outside the definition's keys. */
export type RenewedAttribute = (typeof RENEWED_IDENTIFIERS)[number]['attribute']

/** A value a copied IED carries, to make unique in the project. */
export type CopiedIdentifier = {
	/** The record id of the copied element holding the value. */
	id: string
	attribute: RenewedAttribute
	value: string
}

export type RenewIdentifiersParams = {
	identifiers: readonly CopiedIdentifier[]
	/** The rename of the IED: a value naming `from` as an object reference names `to` instead. */
	rename: { from: string; to: string }
	/**
	 * The `inst` of each logical device of the copied IED: a value follows the rename when the IED's name is followed by
	 * one of them and `/`, and by nothing else.
	 */
	deviceInstances: ReadonlySet<string>
	/** Every value of each attribute the project holds already, the copy's own excluded. */
	taken: Readonly<Record<RenewedAttribute, ReadonlySet<string>>>
}

/** A value of a copy that changes, and the value written. */
export type RenewedIdentifier = CopiedIdentifier & { renewed: string }

export type NumberedValueParams = {
	value: string
	/** The values already held: the number is the first that is none of them. */
	held: ReadonlySet<string>
}

/** A value of a copy that changes, with the tag of the element holding it. */
export type RenewedElement = RenewedIdentifier & { tagName: Scl.ElementsOf }
