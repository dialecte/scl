import { companionsWhere } from './companions-where'
import { resolveControlBlockInSection } from './resolve-control-block'
import { resolveSignalLogicalNode } from './resolve-signal-logical-node'
import { subscribeRefusalOf } from './subscribe-refusal'

import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The other ExtRefs of the logical node of an ExtRef still bound to no control block, naming the same publisher logical
 * node and data object, linked to no other signal, and that the control block can serve: the ExtRefs an `unsubscribe`
 * would end with it, to bind with it. Their data not being in the data set, they are left out.
 */
// dialecte-allow shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
export async function companionsToSubscribe(params: {
	context: DataflowContext
	extRef: IedNode<'ExtRef'>
	controlBlock: ControlBlockNode
	entries: readonly IedNode<'FCDA'>[]
	signalOf: ReadonlyMap<string, Scl.Ref<'SourceRef' | 'ControlRef'>>
}): Promise<IedNode<'ExtRef'>[]> {
	const { context, extRef, controlBlock, entries, signalOf } = params
	const iedSection = await context.iedSection()
	const publisher = await resolveSignalLogicalNode({ element: extRef, context })
	if (!publisher) return []

	function canBeBound(candidate: IedNode<'ExtRef'>): boolean {
		return (
			!resolveControlBlockInSection({ extRef: candidate, iedSection }) &&
			!subscribeRefusalOf({ extRef: candidate, controlBlock, entries })
		)
	}
	return companionsWhere({
		context,
		extRef,
		signalOf,
		publisher,
		candidates: iedSection.extRefs,
		accepts: canBeBound,
	})
}
