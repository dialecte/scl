import { resolveControlBlockInSection } from './resolve-control-block'

import type { DataflowContext } from './dataflow-context.types'
import type { IedNode, IedSection } from './ied-section.types'

/**
 * The ExtRefs naming each control block, by the id of the control block, in document order: each
 * ExtRef goes to the control block `resolveControlBlock` finds for it, by its uuid or by its names.
 */
export async function readExtRefsByControlBlock(params: {
	context: DataflowContext
}): Promise<ReadonlyMap<string, readonly IedNode<'ExtRef'>[]>> {
	const iedSection = await params.context.iedSection()
	return extRefsByControlBlockOf({ iedSection })
}

/** The ExtRefs naming each control block of an IED section, by control block id, in document order. */
export function extRefsByControlBlockOf(params: {
	iedSection: IedSection
}): ReadonlyMap<string, readonly IedNode<'ExtRef'>[]> {
	const { iedSection } = params
	const byControlBlock = new Map<string, IedNode<'ExtRef'>[]>()
	for (const extRef of iedSection.extRefs) {
		const controlBlock = resolveControlBlockInSection({ extRef, iedSection })
		if (!controlBlock) continue
		const held = byControlBlock.get(controlBlock.record.id) ?? []
		held.push(extRef)
		byControlBlock.set(controlBlock.record.id, held)
	}
	return byControlBlock
}
