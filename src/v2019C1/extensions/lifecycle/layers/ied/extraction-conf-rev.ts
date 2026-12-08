import { nextConfRev } from './conf-rev'
import { CONF_REV_STEP } from './conf-rev.constants'

import type { ExtractionConfRev } from './conf-rev.types'
import type { Scl } from '@/v2019C1/config'

/**
 * An affected source control's counter, read before any output writes, and its one increment: the raised value, or the
 * refusal (`invalid`: no unsigned 32-bit number, `overflow`: the step passes its limit) with the value read, left as it
 * is in the copy and told in the result.
 */
export function extractionConfRev(params: {
	source: Scl.Ref<'ReportControl' | 'GSEControl' | 'SampledValueControl'>
	value: string | undefined
}): ExtractionConfRev {
	const { value } = params
	const next = nextConfRev({ value, step: CONF_REV_STEP })
	if ('next' in next) return { confRev: next.next }
	return { notRaised: { value: value ?? '', refusal: next.refusal } }
}
