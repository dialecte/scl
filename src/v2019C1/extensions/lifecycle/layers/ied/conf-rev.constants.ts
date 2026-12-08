import { CONF_REV_CONTROL_TAG_NAMES } from './bump-data-set-conf-revs.constants'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

/** The common step for control configuration revision changes. */
export const CONF_REV_STEP = 10_000

/**
 * Whether a control block states its `confRev` by definition (read from the generated definition, not listed by hand):
 * required on a report control, optional on a GOOSE and a sampled value control.
 */
export const CONF_REV_REQUIRED: ReadonlyMap<string, boolean> = new Map(
	CONF_REV_CONTROL_TAG_NAMES.map((tagName) => {
		const details: object = SCL_DIALECTE_CONFIG.definition[tagName].attributes.details.confRev
		return [tagName, 'required' in details && details.required === true]
	}),
)

/** The type of a control block's `confRev` (`xs:unsignedInt`): the bound a raise is checked against comes from it. */
export const CONF_REV_TYPE =
	SCL_DIALECTE_CONFIG.definition.ReportControl.attributes.details.confRev.type
