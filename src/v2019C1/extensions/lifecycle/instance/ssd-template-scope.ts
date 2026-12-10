import { scopeWithin } from './resolve-template-scope'

import type { ScopeOfOwnedParams, SsdScopeOfParams, SsdTemplateScope } from './template-scope.types'
import type { Scl } from '@/v2019C1/config'

/** The ssd scope an entry's scope gives: the frames and the primaries are reached alike. */
export function ssdScopeOf(params: SsdScopeOfParams): SsdTemplateScope {
	return { frames: params.scope, primaries: params.scope }
}

/**
 * The ssd scope of the instances one operation owns (R7): the listed frames and primaries, and what lies under them. No
 * level above a frame is in it.
 */
export function scopeOfOwned(params: ScopeOfOwnedParams): SsdTemplateScope {
	const { frames, primaries } = params
	return {
		frames: scopeWithin({ roots: frames.map(rootOf) }),
		primaries: scopeWithin({ roots: primaries.map(rootOf) }),
		owned: primaries,
	}
}

/** The root a record or a ref names. */
function rootOf(element: { tagName: string; id?: string }): Scl.Ref<Scl.ElementsOf> {
	return { tagName: element.tagName, id: element.id ?? '' } as Scl.Ref<Scl.ElementsOf>
}
