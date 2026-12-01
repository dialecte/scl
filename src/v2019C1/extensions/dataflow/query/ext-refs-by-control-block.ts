import { resolveControlBlockInSection } from './resolve-control-block'

import type { DataflowContext } from './dataflow-context.types'
import type { IedNode } from './ied-section.types'

/**
 * The ExtRefs naming each control block, by the id of the control block, in document order: each
 * ExtRef goes to the control block `resolveControlBlock` finds for it, by its uuid or by its names.
 */
export async function readExtRefsByControlBlock(params: {
	context: DataflowContext
}): Promise<ReadonlyMap<string, readonly IedNode<'ExtRef'>[]>> {
	const { context } = params
	const iedSection = await context.iedSection()
	const { extRefs } = iedSection
	const byControlBlock = new Map<string, IedNode<'ExtRef'>[]>()
	for (const extRef of extRefs) {
		const controlBlock = resolveControlBlockInSection({ extRef, iedSection })
		if (!controlBlock) continue
		const held = byControlBlock.get(controlBlock.record.id) ?? []
		held.push(extRef)
		byControlBlock.set(controlBlock.record.id, held)
	}
	return byControlBlock
}
