import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants'

import type { TupleReferencePair } from '@/v2019C1/constants'

/**
 * The references naming an access point of the IED they name by names (`apRef`, `apName` of a `ConnectedAP`), whose
 * access point has no uuid of its own on them: a registration (`IEDName`, `ClientLN`), an association and a connected
 * access point. `ExtCtrl` names its access point the same way and is left to the application references' track.
 */
export const ACCESS_POINT_NAME_REFERRER_TAGS = [
	'IEDName',
	'ClientLN',
	'Association',
	'ConnectedAP',
] as const satisfies readonly (keyof typeof TUPLE_REFERENCE_PAIRS)[]

/** The tuple registry of those tags, read as plain pairs (one widening, no per-entry cast). */
export const PAIRS_BY_TAG: Readonly<
	Record<(typeof ACCESS_POINT_NAME_REFERRER_TAGS)[number], readonly TupleReferencePair[]>
> = TUPLE_REFERENCE_PAIRS
