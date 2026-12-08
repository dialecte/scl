import { nextConfRev, statedConfRevOf } from './conf-rev'
import { CONF_REV_REQUIRED, CONF_REV_STEP } from './conf-rev.constants'

import type { ExtractionConfRev } from './conf-rev.types'
import type { Scl } from '@/v2019C1/config'

/**
 * An affected source control's counter, read before any output writes, and its one increment: the raised value, or none (`absent`: it states no counter), or the
 * refusal (`invalid`: no unsigned 32-bit number, `overflow`: the step passes its limit) with the value read, left as it
 * is in the copy and told in the result.
 */
export function extractionConfRev(params: {
	source: Scl.Ref<'ReportControl' | 'GSEControl' | 'SampledValueControl'>
	value: string | undefined
}): ExtractionConfRev {
	const { value, source } = params
	const stated = statedConfRevOf({
		value,
		required: CONF_REV_REQUIRED.get(source.tagName) === true,
	})
	const next = nextConfRev({ stated, step: CONF_REV_STEP })
	if ('absent' in next) return next
	if ('next' in next) return { confRev: next.next }
	return { notRaised: { value: value ?? '', refusal: next.refusal } }
}
