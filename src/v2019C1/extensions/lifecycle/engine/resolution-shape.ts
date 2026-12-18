import {
	DECISION_SHAPES,
	MAPPING_SHAPES,
	RESOLUTION_FIELDS,
	RESOLUTION_SHAPE,
} from './resolution-shape.constants'
import { isPlainObject } from './resolution-shape.predicates'

import { invariant } from '@dialecte/core/utils'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { DECISION_ACTIONS } from '@/v2019C1/extensions/lifecycle/contract.constants'

import type { ResolutionField } from './resolution-shape.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'

/**
 * Refuse, before anything is read or written, a resolution holding a value its field does not take
 * (`RESOLUTION_VALUE_INVALID`): a resolution that is not an object, a field name it does not have, a value outside what
 * its field takes, a decision or a mapping of a shape it does not read. A value is never taken for a default. An absent
 * resolution (`undefined` or `null`) and a field set to `undefined` are as if not given.
 */
export function assertResolutionShape(params: { resolution: Resolution | null | undefined }): void {
	const { resolution } = params
	if (resolution === undefined || resolution === null) return
	refuseUnless({
		fits: isPlainObject(resolution),
		meta: { field: 'resolution', value: resolution, allowed: RESOLUTION_SHAPE },
	})
	const given = resolution as Record<string, unknown>
	const known = Object.keys(RESOLUTION_FIELDS)
	for (const [field, value] of Object.entries(given)) {
		if (value === undefined) continue
		refuseUnless({ fits: known.includes(field), meta: { field, value, allowed: known } })
	}
	for (const [field, row] of Object.entries(RESOLUTION_FIELDS) as [string, ResolutionField][]) {
		const value = given[field]
		if (value === undefined) continue
		refuseUnless({ fits: row.fits(value), meta: { field, value, allowed: row.allowed } })
	}
	for (const [key, decision] of (resolution.decisions ?? new Map()) as Map<string, unknown>) {
		refuseUnless({
			fits: isGroupDecision(decision),
			meta: { field: 'decisions', key, value: decision, allowed: DECISION_SHAPES },
		})
	}
	for (const [key, mapping] of (resolution.mappings ?? new Map()) as Map<string, unknown>) {
		refuseUnless({
			fits: isMapping(mapping),
			meta: { field: 'mappings', key, value: mapping, allowed: MAPPING_SHAPES },
		})
	}
}

/** Throw `RESOLUTION_VALUE_INVALID` for a value its field does not take. */
function refuseUnless(params: {
	fits: boolean
	meta: { field: string; value: unknown; allowed: readonly string[]; key?: string }
}): void {
	const { fits, meta } = params
	invariant(fits, {
		key: SCL_ERRORS.RESOLUTION_VALUE_INVALID,
		meta,
		detail: `resolution.${meta.field}${meta.key === undefined ? '' : ` ("${meta.key}")`}: ${describe(meta.value)} is none of ${meta.allowed.join(', ')}`,
	})
}

/** Whether a mapping is `{ existing }` naming an element by its id, or `{ create }` with a text name or none. */
function isMapping(mapping: unknown): boolean {
	if (!isPlainObject(mapping)) return false
	if ('existing' in mapping)
		return isPlainObject(mapping.existing) && typeof mapping.existing.id === 'string'
	if ('create' in mapping) {
		return (
			isPlainObject(mapping.create) &&
			(mapping.create.name === undefined || typeof mapping.create.name === 'string')
		)
	}
	return false
}

/** Whether a decision is `'accept'`, `'skip'`, or `{ action, values? }` with text values by attribute name. */
function isGroupDecision(decision: unknown): boolean {
	if (typeof decision === 'string') return isDecisionAction(decision)
	if (!isPlainObject(decision) || !isDecisionAction(decision.action)) return false
	return decision.values === undefined || isTextRecord(decision.values)
}

/** Whether a value is one of the decision actions. */
function isDecisionAction(value: unknown): boolean {
	return (DECISION_ACTIONS as readonly unknown[]).includes(value)
}

/** Whether a value is text by name: an object whose every value is a string. */
function isTextRecord(value: unknown): boolean {
	return isPlainObject(value) && Object.values(value).every((text) => typeof text === 'string')
}

/** A value as the refusal's detail names it. */
function describe(value: unknown): string {
	if (typeof value === 'string') return `"${value}"`
	if (value instanceof Map) return 'a map'
	return JSON.stringify(value) ?? String(value)
}
