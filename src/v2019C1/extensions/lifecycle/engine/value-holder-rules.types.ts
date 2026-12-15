import type { ValueSlot, ValueSlots } from './value-slots.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** A data attribute instance and the slot the type gives it, when the types tell. */
export type HolderSlotParams = {
	holder: AnyTreeRecord
	slot: ValueSlot | undefined
}

/** A slot and the setting group a value is for (`''`: none). */
export type EffectiveOfParams = {
	slot: ValueSlot | undefined
	group: string
}

/** A holder, the data object instance above it and the slots of the tree it is in. */
export type SlotOfParams = { holder: AnyTreeRecord; slots: ValueSlots; parentId: string }
