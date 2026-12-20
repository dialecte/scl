import { findComposedFunctionRefs } from '@/v2019C1/extensions/lifecycle/instance/composed-functions'

import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The functions a copy places beside its root, the ones an Application composes: those of an Application, those its
 * Applications compose outside a Bay (read once with the Bay's scope). None for another root.
 */
export async function readCopyFunctionRefs(params: {
	sourceQuery: Core.Query<Config>
	ref: Scl.Ref<Scl.ElementsOf>
	bayCopyScope: BayCopyScope | undefined
}): Promise<readonly Scl.Ref<'Function'>[]> {
	const { sourceQuery, ref, bayCopyScope } = params
	if (ref.tagName === 'Application') {
		return findComposedFunctionRefs(sourceQuery, ref as Scl.Ref<'Application'>)
	}
	if (ref.tagName === 'Bay') return bayCopyScope?.outsideFunctionRefs ?? []
	return []
}
