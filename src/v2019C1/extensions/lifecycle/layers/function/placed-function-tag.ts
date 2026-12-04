import { FUNCTION_FAMILY_SEED } from './placed-function-tag.constants'

import { landingTag } from '@dialecte/core/helpers'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

import type { Scl } from '@/v2019C1/config'

/**
 * What a function placed under `parent` is: the tag the definition lets a function land as there (a function nested
 * in a function is, per schema, a subfunction). The one rule the placement and the lookup of its instances read. A
 * parent that admits none of the family answers a function, and the parent check refuses it.
 *
 * @intent find the tag a copied or moved function takes under a parent: a Function under a level, a SubFunction under a Function
 */
export function placedFunctionTag(parent: { tagName: string }): Scl.ElementsOf {
	return (landingTag({
		dialecteConfig: SCL_DIALECTE_CONFIG,
		tagName: FUNCTION_FAMILY_SEED,
		parentTagName: parent.tagName,
	}) ?? FUNCTION_FAMILY_SEED) as Scl.ElementsOf
}
