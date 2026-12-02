import type { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants'

/**
 * The references naming an access point of the IED they name by `apRef`, whose access point has no uuid of its own on them:
 * a registration (`IEDName`, `ClientLN`) and an association. `ExtCtrl` names its access point the same way and is left to
 * the application references' track.
 */
export const ACCESS_POINT_NAME_REFERRER_TAGS = [
	'IEDName',
	'ClientLN',
	'Association',
] as const satisfies readonly (keyof typeof TUPLE_REFERENCE_PAIRS)[]
