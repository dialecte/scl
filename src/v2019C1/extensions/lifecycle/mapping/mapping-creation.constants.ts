import { FUNCTION_ROLE_CONTAINERS } from '@/v2019C1/extensions/lifecycle/layers/function/satellites.constants'

import type { CopyCreatesNone } from './mapping-creation.types'

/**
 * What a copy never creates, by verb: the roles a copied function joins (an `fsd` copy) and the levels a copied
 * application or Bay is pasted over (an `asd` or `ssd` copy over several levels), and for a Bay the roles of the functions it
 * copies standalone (a role an Application of the Bay names is created with it). A creation decided for such a row is refused.
 */
export const COPY_CREATES_NONE: CopyCreatesNone = {
	fsd: { kind: 'shared', tagNames: FUNCTION_ROLE_CONTAINERS },
	asd: { kind: 'level' },
	ssd: { kind: 'level', sharedTagNames: FUNCTION_ROLE_CONTAINERS },
}
