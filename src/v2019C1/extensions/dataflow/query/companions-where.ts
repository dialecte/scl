import { resolveSignalLogicalNode } from './resolve-signal-logical-node'

import { DATA_OBJECT_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { CompanionsParams } from './companions-of.types'
import type { IedNode } from './ied-section.types'

/**
 * The ExtRefs among `candidates` implementing the same data object signal as `extRef`: in its logical node, naming the
 * same data object and the `publisher` logical node, linked to no other signal, and that `accepts` (what else the caller
 * asks of a companion: the control block it names, whether it can be bound), in document order.
 */
export async function companionsWhere(
	params: Omit<CompanionsParams, 'inLogicalNode'> & {
		publisher: IedNode<'LN' | 'LN0'>
		candidates: readonly IedNode<'ExtRef'>[]
		accepts: (candidate: IedNode<'ExtRef'>) => boolean | Promise<boolean>
	},
): Promise<IedNode<'ExtRef'>[]> {
	const { context, extRef, signalOf, publisher, candidates, accepts } = params
	if (!extRef.ln) return []
	const signal = signalOf.get(extRef.record.id)?.id
	const dataObject = readAttribute({ record: extRef.record, name: DATA_OBJECT_ATTRIBUTE })
	const companions: IedNode<'ExtRef'>[] = []
	for (const candidate of candidates) {
		if (candidate.record.id === extRef.record.id || candidate.ln?.id !== extRef.ln.id) continue
		const linked = signalOf.get(candidate.record.id)?.id
		if (linked !== undefined && linked !== signal) continue
		if (readAttribute({ record: candidate.record, name: DATA_OBJECT_ATTRIBUTE }) !== dataObject)
			continue
		if (!(await accepts(candidate))) continue
		const candidatePublisher = await resolveSignalLogicalNode({ element: candidate, context })
		if (candidatePublisher?.record.id !== publisher.record.id) continue
		companions.push(candidate)
	}
	return companions
}
