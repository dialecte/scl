import { toRef } from '@dialecte/core/helpers'

import { contribute } from '@/v2019C1/extensions/lifecycle/engine/contribute'
import { assertMappingDecided } from '@/v2019C1/extensions/lifecycle/mapping'

import type { ContributeIntoMappedParams } from './contribute-into-mapped.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ContributeResult } from '@/v2019C1/extensions/lifecycle/engine/contribute.types'
import type { ResolvedMapping } from '@/v2019C1/extensions/lifecycle/mapping'
import type * as Core from '@dialecte/core'

/**
 * Pour a shared source element (a category, a role) into the element of the project it lands on: the one the operation
 * already placed it on (`target`), else the one its mapping resolves to (`resolveMapping`, the answer the report read).
 * Nothing when it is to be created. Its mapping undecided: refused, nothing written until the consumer chose.
 */
export async function contributeIntoMapped<GenericTag extends Scl.ElementsOf>(
	tx: Core.Transaction<Config>,
	params: ContributeIntoMappedParams<GenericTag>,
): Promise<(ContributeResult & { target: Scl.Ref<GenericTag> }) | undefined> {
	const { resolved, ...contribution } = params
	const target = params.target ?? findMappedElement({ sourceRef: params.source, resolved })
	if (!target) return undefined
	const contributed = await contribute(tx, { ...contribution, target })
	return { ...contributed, target }
}

/**
 * The element of the project a shared source element is mapped onto, as resolved before anything was written — none
 * when it is to be created. Nothing is decided for it: refused.
 */
function findMappedElement<GenericTag extends Scl.ElementsOf>(params: {
	sourceRef: Scl.Ref<GenericTag> & { id: string }
	resolved: ResolvedMapping | undefined
}): Scl.Ref<GenericTag> | undefined {
	const { sourceRef, resolved } = params
	if (!resolved) return undefined
	assertMappingDecided({ sourceRef, resolved })
	const { existing } = resolved
	// a shared element maps onto an element of its own tag
	return existing ? (toRef(existing) as Scl.Ref<GenericTag>) : undefined
}
