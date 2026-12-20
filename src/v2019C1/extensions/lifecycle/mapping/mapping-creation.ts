import { COPY_CREATES_NONE } from './mapping-creation.constants'

import type { CopyCreatesNoneParams } from './mapping-creation.types'

/**
 * Whether a copy creates nothing for a mapping: a role row of a copied function, a level row of a copied application.
 * The report marks such a row `canCreate: false`, the apply refuses a creation decided for it.
 */
export function copyCreatesNone(params: CopyCreatesNoneParams): boolean {
	const { scenario, verb, mapping, creatableRoleIds } = params
	if (scenario !== 'copy') return false
	if (verb === 'fsd') {
		const { kind, tagNames } = COPY_CREATES_NONE.fsd
		return mapping.kind === kind && tagNames.some((tagName) => tagName === mapping.tagName)
	}
	if (verb === 'asd') return mapping.kind === COPY_CREATES_NONE.asd.kind
	if (verb === 'ssd') {
		const { kind, sharedTagNames } = COPY_CREATES_NONE.ssd
		if (mapping.kind === kind) return true
		const isRole =
			mapping.kind === 'shared' && sharedTagNames.some((tagName) => tagName === mapping.tagName)
		return isRole && !creatableRoleIds?.has(mapping.id ?? '')
	}
	return false
}
