import { CONF_REV_REQUIRED, CONF_REV_TYPE } from './conf-rev.constants'

import { validateValue } from '@dialecte/core/utils'

import { readAttribute } from '@/v2019C1/helpers'

import type {
	ConfRevRaise,
	NextConfRev,
	RaiseRevisionParams,
	StatedConfRev,
} from './conf-rev.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * A revision `step` above `value`, as the type of the attribute holds it: refused when `value` is no integer of the
 * type (`invalid`) or the sum is none (`overflow`). The bound is the type's, read from core's value check; the sum is
 * made on whole numbers of any size, so a value past 2^53 is not rounded. Pure: each caller says what a refusal means.
 */
export function raiseRevision(params: RaiseRevisionParams): NextConfRev {
	const { value, step, type } = params
	const written = value?.trim()
	if (written === undefined || validateValue({ value: written, type })) {
		return { refusal: 'invalid' }
	}
	const next = String(BigInt(written) + BigInt(step))
	return validateValue({ value: next, type }) ? { refusal: 'overflow' } : { next }
}

/**
 * What a control block states as its `confRev`, the definition applied: `required` is whether the definition makes the
 * attribute required (a report control), else optional (a GOOSE or sampled value control). One stating none has nothing
 * to raise where it is optional (`absent`) and is refused (`invalid`) where it is required. Pure.
 */
export function statedConfRevOf(params: {
	value: string | undefined
	required: boolean
}): StatedConfRev {
	const { value, required } = params
	if (value !== undefined) return { value }
	return required ? { refusal: 'invalid' } : { absent: true }
}

/** The `confRev` a control block states, the definition of its tag applied (see `statedConfRevOf`). */
export function statedConfRev(block: AnyRawRecord): StatedConfRev {
	const value = readAttribute({
		record: block,
		name: 'confRev',
		defaults: 'none',
		fullObject: true,
	})?.value
	return statedConfRevOf({ value, required: CONF_REV_REQUIRED.get(block.tagName) === true })
}

/**
 * A control block's next configuration revision, `step` above what it states: see `raiseRevision`, over
 * `xs:unsignedInt`; `absent` when it states none that the definition allows.
 */
export function nextConfRev(params: { stated: StatedConfRev; step: number }): ConfRevRaise {
	const { stated, step } = params
	if ('value' in stated) return raiseRevision({ value: stated.value, step, type: CONF_REV_TYPE })
	return stated
}
