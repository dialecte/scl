import type { TypeContext } from './value-ownership.types'
import type {
	TypeDefault,
	ValueTypes,
} from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * A data attribute a `DOI` / `SDI` may hold a `DAI` of: its kind and whether its value is imported (what makes it the
 * project's to set), whether an object reference of it is moved to the project's names, and its type defaults.
 */
export type ValueSlot = {
	valKind: string | undefined
	imported: boolean
	/** An object reference: imported, its values are compared in the project's names. */
	objectReference: boolean
	defaults: readonly TypeDefault[]
}

/** What the type of a `DOI` / `SDI` lets it hold: the type, and each data attribute by name. */
export type SlotSet = { typeId: string; byName: ReadonlyMap<string, ValueSlot> }

/** The slots of each data object instance of a tree, by its record id. */
export type ValueSlots = ReadonlyMap<string, SlotSet>

export type SlotsUnderParams = {
	node: AnyTreeRecord
	context: TypeContext | undefined
	types: ValueTypes
}

export type SlotsOfParams = { typeId: string; types: ValueTypes }
