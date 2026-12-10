import {
	COLLAPSED_BLANKS,
	END_BLANK,
	VALUE_KIND_DATATYPE,
	VALUE_KINDS,
} from './value-kind.constants'

import { validateValue } from '@dialecte/core/utils'

import type { SpecifiedValue } from './build-input.types'
import type { ValueKind } from './value-kind.types'

/**
 * The canonical `valKind` a value written in a specification names, `undefined` when the schema refuses it. The schema
 * reads the value with its whitespace collapsed, so a padded `" Set"` names `Set`.
 */
export function valueKindOf(params: { value: string }): ValueKind | undefined {
	const { value } = params
	if (validateValue({ value, type: VALUE_KIND_DATATYPE })) return undefined
	const collapsed = value.replace(COLLAPSED_BLANKS, ' ').replace(END_BLANK, '')
	return VALUE_KINDS.find(function isKind(kind): kind is ValueKind {
		return kind === collapsed
	})
}

/**
 * What a specified value carries of the `valKind` its `DAS` names: the canonical kind, nothing when it names none, and
 * `valKindDropped` when it names one the schema refuses (the value is still planned, without the kind).
 */
export function specifiedValueKind(params: {
	raw: string | undefined
}): Pick<SpecifiedValue, 'valKind' | 'valKindDropped'> {
	const { raw } = params
	if (raw === undefined) return {}
	const valKind = valueKindOf({ value: raw })
	return valKind ? { valKind } : { valKindDropped: true }
}
