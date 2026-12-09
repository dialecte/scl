import { readConstraintScope } from './find-constraint-violation'
import { scopesTellingTargetsApart } from './names-follow-targets'
import { violationInScopes } from './placement-violation'
import { UNIQUE_VALUE_ATTEMPTS } from './resolve-unique-value.constants'

import { throwDialecteError } from '@dialecte/core'

import type { ConstraintScope, FieldDefaults } from './find-constraint-violation.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Resolve a collision-free value for the editable attribute `attr` of an element
 * being placed under `parentRef`, generic over `attr` (not hardcoded to `name`).
 *
 *  - candidate unique as-is -> returns its current `attr` value unchanged;
 *  - otherwise numbers it: `<value>_1`, `<value>_2`, … — and a value that already ends with
 *    a number gets the next free number instead of a second one (`Prot_1` taken -> `Prot_2`,
 *    never `Prot_1_1`). The first value free where the element sits is the one returned.
 *
 * A sibling a tuple reference tells apart by uuid is not compared (see `violationInScopes`), as the report and the
 * commit read it. One format, owned by the engine. `excludeId` skips the element itself when re-checking an
 * in-place value.
 */
export async function resolveUniqueValue(
	query: Core.Query<Config>,
	params: {
		parentRef: Scl.Ref<Scl.ElementsOf>
		childTag: string
		candidate: Record<string, string | undefined>
		attr: string
		excludeId?: string
	},
): Promise<string> {
	const { parentRef, childTag } = params
	const scope = await readConstraintScope(query, { parentRef, childTag })
	return findUniqueValueInScope({ ...params, scope })
}

/**
 * {@link resolveUniqueValue} on a scope already read: the scope does not change between
 * attempts, so the values are tried in memory. Pure, apart from the error when none is free.
 */
export function findUniqueValueInScope(params: {
	scope: ConstraintScope
	parentRef: Scl.Ref<Scl.ElementsOf>
	childTag: string
	candidate: Record<string, string | undefined>
	attr: string
	excludeId?: string
	/** How a key field the element does not write is read (see `findViolationInScope`). Default: `stored`. */
	fieldDefaults?: FieldDefaults
}): string {
	const { scope, parentRef, childTag, candidate, attr, excludeId, fieldDefaults } = params
	const base = candidate[attr] ?? ''
	// the uuid a tuple reference names is not a numbered field: the scopes it tells apart hold for every value tried
	const scopes = scopesTellingTargetsApart({ scope, tagName: childTag, candidate })
	if (!violationInScopes({ scopes, candidate, excludeId, fieldDefaults })) return base

	const { stem, next } = splitNumber(base)
	for (let attempt = next; attempt < next + UNIQUE_VALUE_ATTEMPTS; attempt++) {
		const value = numberedWith({ stem, number: attempt })
		const trial = { ...candidate, [attr]: value }
		if (!violationInScopes({ scopes, candidate: trial, excludeId, fieldDefaults })) return value
	}

	throwDialecteError('UNIQUE_CONSTRAINT_VIOLATION', {
		detail: `could not resolve a unique ${attr} for <${childTag}> under <${parentRef.tagName}> after ${UNIQUE_VALUE_ATTEMPTS} attempts`,
		ref: parentRef,
		meta: { attr, childTag, value: base },
	})
}

/**
 * A value read in the engine's own numbering: the part before a trailing `_<n>` and the number
 * to try first — the next one, or 1 when the value carries none.
 *
 * @internal shared with the copy of an IED, which numbers the identifiers it renews the way the engine numbers a name
 */
export function splitNumber(value: string): { stem: string; next: number } {
	const numbered = /^(.+)_(\d+)$/.exec(value)
	if (!numbered) return { stem: value, next: 1 }
	return { stem: numbered[1], next: Number(numbered[2]) + 1 }
}

/**
 * A value in the engine's own numbering: the stem and `_<number>`.
 *
 * @internal shared with the copy of an IED, which numbers the identifiers it renews the way the engine numbers a name
 */
export function numberedWith(params: { stem: string; number: number }): string {
	return `${params.stem}_${params.number}`
}
