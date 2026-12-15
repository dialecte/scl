import { IDENTITY_ATTRIBUTES } from './value-holder-rules.constants'
import { SETTABLE_VALUE_KIND } from './value-ownership.constants'

import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { SETTING_GROUP_ATTRIBUTE } from '@/v2019C1/extensions/data-model/transaction/unlock-lnode.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import { VALUE_IMPORTED } from '@/v2019C1/helpers/value-import.constants'

import type { EffectiveOfParams, HolderSlotParams, SlotOfParams } from './value-holder-rules.types'
import type { ValueSlot } from './value-slots.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** The value a data attribute stands at for a setting group when its instance gives none: the type's, else the one for all groups. */
export function effectiveOf(params: EffectiveOfParams): string | undefined {
	const { slot, group } = params
	const defaults = slot?.defaults ?? []
	// an array data attribute holds a default per index: none of them stands for the whole
	if (defaults.filter((candidate) => candidate.sGroup === undefined).length > 1) return undefined
	return (
		defaults.find((candidate) => (candidate.sGroup ?? '') === group)?.value ??
		defaults.find((candidate) => candidate.sGroup === undefined)?.value
	)
}

/** The setting group of a `Val` (`''`: none). */
export function groupOf(value: AnyTreeRecord): string {
	return readAttribute({ record: value, name: SETTING_GROUP_ATTRIBUTE, defaults: 'none' })
}

/** The `Val`s a data attribute instance holds. */
export function valuesOf(holder: AnyTreeRecord): AnyTreeRecord[] {
	return holder.tree.filter((child) => child.tagName === VALUE_TAGS.value)
}

/**
 * Whether a data attribute instance holds nothing but values equal to its type's default for their group. The project
 * may set the value: a device-owned one is never left to a default.
 */
export function isLeftToDefault(params: HolderSlotParams): boolean {
	const { holder, slot } = params
	if (!isSettable({ holder, slot }) || !isOnlyValues(holder)) return false
	return valuesOf(holder).every(
		(value) => effectiveOf({ slot, group: groupOf(value) }) === value.value.trim(),
	)
}

/** Whether a data attribute instance holds nothing but its values: no attribute but its name, no child but `Val`s. */
export function isOnlyValues(holder: AnyTreeRecord): boolean {
	const attributes = Object.keys(readAttributes({ record: holder, defaults: 'none' }))
	return (
		attributes.every((name) => IDENTITY_ATTRIBUTES.includes(name)) &&
		holder.tree.every((child) => child.tagName === VALUE_TAGS.value)
	)
}

/** The only value of a plain data attribute instance (`Val`s of no setting group), when it holds one. */
export function plainValueOf(holder: AnyTreeRecord): string | undefined {
	const values = valuesOf(holder)
	const [only] = values
	return values.length === 1 && only && groupOf(only) === '' ? only.value.trim() : undefined
}

/** Whether a `Val` is one of a setting group. */
export function isGroupValue(value: AnyTreeRecord): boolean {
	return value.tagName === VALUE_TAGS.value && groupOf(value) !== ''
}

/** The name of an element. */
export function nameOf(node: AnyTreeRecord): string {
	return readAttribute({ record: node, name: 'name', defaults: 'none' })
}

/** The index of a data attribute instance (`''`: none). */
export function ixOf(node: AnyTreeRecord): string {
	return readAttribute({ record: node, name: 'ix', defaults: 'none' })
}

/**
 * Whether the project may set the value of a data attribute instance: its own kind and import, else its data attribute's
 * (the rule of `valueDefinitionOf`). A value the device owns is never paired, kept or left to a default.
 */
export function isSettable(params: HolderSlotParams): boolean {
	const { holder, slot } = params
	if (!slot) return false
	const kind = readAttribute({ record: holder, name: 'valKind', defaults: 'none' }) || slot.valKind
	return kind === SETTABLE_VALUE_KIND || isImported(params)
}

/** Whether the value of a data attribute instance is imported: its own say, else its data attribute's. */
export function isImported(params: HolderSlotParams): boolean {
	const { holder, slot } = params
	const own = readAttribute({ record: holder, name: 'valImport', defaults: 'none' })
	return own ? VALUE_IMPORTED.has(own) : (slot?.imported ?? false)
}

/** The slot the type gives a data attribute instance, below the data object instance `parentId`. */
export function slotOf(params: SlotOfParams): ValueSlot | undefined {
	return params.slots.get(params.parentId)?.byName.get(nameOf(params.holder))
}

/**
 * Whether a data object, a sub-instance or a data attribute instance holds nothing but values equal to their defaults,
 * all of them settable: the project may leave the whole to its defaults.
 */
export function isHolderLeftToDefault(params: SlotOfParams): boolean {
	const { holder, slots } = params
	if (holder.tagName === VALUE_TAGS.attribute)
		return isLeftToDefault({ holder, slot: slotOf(params) })
	const attributes = Object.keys(readAttributes({ record: holder, defaults: 'none' }))
	return (
		attributes.every((name) => IDENTITY_ATTRIBUTES.includes(name)) &&
		holder.tree.length > 0 &&
		holder.tree.every((child) =>
			isHolderLeftToDefault({ holder: child, slots, parentId: holder.id }),
		)
	)
}
