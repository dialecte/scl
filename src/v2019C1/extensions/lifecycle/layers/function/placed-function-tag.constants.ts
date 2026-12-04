import { readTagFamily } from '@dialecte/core/helpers'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

import type { Scl } from '@/v2019C1/config'

/**
 * The tag a copy of a function starts from, the one named by the product: a function is the unit that travels (a
 * Function; the other tag of its family is what it becomes when nested).
 */
export const FUNCTION_FAMILY_SEED = 'Function' as const satisfies Scl.ElementsOf

/**
 * The tags a function placed by the lifecycle carries: a function, then its nested twin (read from the definition by
 * the core tag-family helper, which keeps it per config).
 */
export const PLACED_FUNCTION_TAGS: readonly Scl.ElementsOf[] = [
	FUNCTION_FAMILY_SEED,
	...(readTagFamily({ dialecteConfig: SCL_DIALECTE_CONFIG })[FUNCTION_FAMILY_SEED] ?? []),
] as readonly Scl.ElementsOf[]

/** The tag a function takes nested in another: the second of its family. */
export const NESTED_FUNCTION_TAG = PLACED_FUNCTION_TAGS[1] as Scl.ElementsOf
