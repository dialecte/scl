import { CONF_REV_TYPE } from './conf-rev.constants'

import { validateValue } from '@dialecte/core/utils'

import type { NextConfRev, RaiseRevisionParams } from './conf-rev.types'

/**
 * A revision `step` above `value`, as the type of the attribute holds it: refused when `value` is no integer of the
 * type (`invalid`) or the sum is none (`overflow`). The bound is the type's, read from core's value check; the sum is
 * made on whole numbers of any size, so a value past 2^53 is not rounded. Pure: each caller says what a refusal means.
 */
export function raiseRevision(params: RaiseRevisionParams): NextConfRev {
	const { value, step, type } = params
	const written = value?.trim()
	if (
		written === undefined ||
		!/^[+-]?\d+$/.test(written) ||
		validateValue({ value: written, type })
	) {
		return { refusal: 'invalid' }
	}
	const next = String(BigInt(written) + BigInt(step))
	return validateValue({ value: next, type }) ? { refusal: 'overflow' } : { next }
}

/** A control block's next configuration revision, `step` above `value`: see `raiseRevision`, over `xs:unsignedInt`. */
export function nextConfRev(params: { value: string | undefined; step: number }): NextConfRev {
	return raiseRevision({ ...params, type: CONF_REV_TYPE })
}
