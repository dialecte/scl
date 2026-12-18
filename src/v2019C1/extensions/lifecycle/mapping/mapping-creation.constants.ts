import { FUNCTION_ROLE_CONTAINERS } from '@/v2019C1/extensions/lifecycle/layers/function/satellites.constants'

import type { CopyCreatesNone } from './mapping-creation.types'

/**
 * What a copy never creates, by verb: the roles a copied function joins (an `fsd` copy) and the levels a copied
 * application is pasted over (an `asd` copy over several levels). A creation decided for such a row is refused.
 */
export const COPY_CREATES_NONE: CopyCreatesNone = {
	fsd: { kind: 'shared', tagNames: FUNCTION_ROLE_CONTAINERS },
	asd: { kind: 'level' },
}
