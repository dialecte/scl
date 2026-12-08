import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

/** The common step for control configuration revision changes. */
export const CONF_REV_STEP = 10_000

/** The type of a control block's `confRev` (`xs:unsignedInt`): the bound a raise is checked against comes from it. */
export const CONF_REV_TYPE =
	SCL_DIALECTE_CONFIG.definition.ReportControl.attributes.details.confRev.type
