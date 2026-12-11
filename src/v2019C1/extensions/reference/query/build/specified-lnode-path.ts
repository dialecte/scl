import { buildMappedLNodePath } from './build-mapped-lnode-path'

import { SPECIFIED_NAMING_ATTRIBUTES } from '@/v2019C1/constants'

import type { SpecifiedLNodePathParams } from './specified-lnode-path.types'

/**
 * The name path of the logical node a specified naming names (`sIedName/sLdInst/sPrefix sLnClass sLnInst`), the key
 * `LogicalNodeIndex.byPath` holds a logical node under; its class `lnClass` when the specified naming keeps none.
 * `null` when it names no logical node (no IED, a specified naming on no IED, no logical device or no class).
 */
export function specifiedLNodePath(params: SpecifiedLNodePathParams): string | null {
	const { specifiedAttributes, lnClass } = params
	const specified = Object.fromEntries(
		[...SPECIFIED_NAMING_ATTRIBUTES].map(([name, specifiedName]) => [
			name,
			specifiedAttributes[specifiedName] || undefined,
		]),
	)
	return buildMappedLNodePath({ ...specified, lnClass: specified.lnClass ?? lnClass })
}
