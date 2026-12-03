import { resolveSideAllocation } from './resolve-data-allocation'

import type { DanglingLink, SpecifiedDataflow } from '../dataflow.types'
import type { DataflowContext } from './dataflow-context.types'
import type { SignalData } from './resolve-data-allocation.types'
import type { SectionNode } from './section-node.types'

/**
 * Where the two LNodes of a signal are implemented: the IED of the LN each is mapped to. The data the signal names on the
 * other LNode decides first (its `DAS`, `SDS` or `DOS` mapping), then the LNode's own mapping; an LNode assigned to no IED
 * is allocated to the one IED all its data name. Both in one IED is `same-ied`, in two `inter-ied`; `unallocated` when
 * one is not mapped to an LN of the document (or the signal names no other LNode). The IEDs are returned with it, and the
 * `mappedLnUuid` and `lnUuid` read on the way that name no logical node.
 */
export async function resolveAllocation(params: {
	holder: SectionNode<'LNode'>
	other: SectionNode<'LNode'> | undefined
	otherData: SignalData | undefined
	context: DataflowContext
}): Promise<{
	allocation: SpecifiedDataflow['specification']['allocation']
	mappedIeds: SpecifiedDataflow['specification']['mappedIeds']
	dangling: DanglingLink[]
}> {
	const { holder, other, otherData, context } = params
	// an input names no data of its holder
	const holderSide = await resolveSideAllocation({ lnode: holder, data: undefined, context })
	const otherSide =
		other && (await resolveSideAllocation({ lnode: other, data: otherData, context }))
	const mappedIeds = { holder: holderSide.ied, other: otherSide?.ied }
	return {
		allocation: allocationOf(mappedIeds),
		mappedIeds,
		dangling: withoutRepeats([...(otherSide?.dangling ?? []), ...holderSide.dangling]),
	}
}

/** The links once each: the two sides may be the same LNode. */
function withoutRepeats(links: readonly DanglingLink[]): DanglingLink[] {
	const seen = new Set<string>()
	return links.filter(function firstOfItsKind({ element, attribute }) {
		const key = `${element.tagName}:${element.id}:${attribute}`
		if (seen.has(key)) return false
		seen.add(key)
		return true
	})
}

function allocationOf(
	mappedIeds: SpecifiedDataflow['specification']['mappedIeds'],
): SpecifiedDataflow['specification']['allocation'] {
	const { holder, other } = mappedIeds
	if (!holder || !other) return 'unallocated'
	return holder.id === other.id ? 'same-ied' : 'inter-ied'
}
