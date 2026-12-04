import { dataPathsOverlap, pathStartsWith } from './lnodes-through-data'
import { resolveSignalLogicalNode } from './resolve-signal-logical-node'

import {
	DATA_ATTRIBUTE_ATTRIBUTE,
	DATA_OBJECT_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { readAttributes } from '@/v2019C1/helpers'

import type { ImplementationOnlyLNodes } from '../dataflow.types'
import type { DataflowContext } from './dataflow-context.types'
import type { IedNode } from './ied-section.types'
import type { LNodesByLogicalNode } from './implementation-only-lnodes.types'
import type { ImplementedData, LNodesThroughData } from './lnodes-through-data.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The LNodes of the process section mapped to each logical node, in document order: the mapping
 * the allocation of the signals reads (the `lnUuid` of an LNode first, else its names), turned
 * around once per call. Not the before-commit release of deleted logical nodes: that hook reads the
 * LNodes naming the logical nodes a transaction deletes; this reads none, it inverts what the call holds.
 */
export async function readLNodesByLogicalNode(params: {
	context: DataflowContext
}): Promise<LNodesByLogicalNode> {
	const { context } = params
	const { lnodes } = await context.processSection()
	const mapped = await context.mappedProcessLNodes()
	const byLogicalNode = new Map<string, Scl.Ref<'LNode'>[]>()
	for (const lnode of lnodes.values()) {
		const logicalNode = mapped.get(lnode.record.id)?.ln
		if (!logicalNode) continue
		const ref: Scl.Ref<'LNode'> = { tagName: 'LNode', id: lnode.record.id }
		const mappedToIt = byLogicalNode.get(logicalNode.id)
		if (mappedToIt) mappedToIt.push(ref)
		else byLogicalNode.set(logicalNode.id, [ref])
	}
	return byLogicalNode
}

/**
 * The LNodes on both ends of an implementation-only ExtRef. The sender side: those mapped to the logical node its signal
 * names (the uuid wins, else its names) as a whole, except those whose data the ExtRef names are mapped elsewhere, and
 * those whose `DOS`, `SDS` or `DAS` that logical node implements for the data the ExtRef names. The subscriber side: those
 * mapped to the logical node holding the ExtRef as a whole, and the LNodes assigned to no IED some data of which it
 * implements. Each side in document order. Dataflows whose sides share a logical node share the same read-only list.
 */
export async function implementationOnlyLNodes(params: {
	extRef: IedNode<'ExtRef'>
	lnodesByLogicalNode: LNodesByLogicalNode
	throughData: LNodesThroughData
	context: DataflowContext
}): Promise<ImplementationOnlyLNodes> {
	const { extRef, lnodesByLogicalNode, throughData, context } = params
	const sender = await resolveSignalLogicalNode({ element: extRef, context })
	const named = dataNamedBy(extRef)
	const asAWhole = sender ? (lnodesByLogicalNode.get(sender.record.id) ?? []) : []
	const redirected = sender ? (throughData.redirectedFrom.get(sender.record.id) ?? []) : []
	const implementing = sender ? (throughData.implementedBy.get(sender.record.id) ?? []) : []
	const subscribing = extRef.ln ? (throughData.unassignedByLogicalNode.get(extRef.ln.id) ?? []) : []
	return {
		sender: inDocumentOrder({
			lnodes: [
				...asAWhole.filter((lnode) => !redirectedAway({ redirected, named, lnode })),
				...(named
					? implementing
							.filter(
								(entry) =>
									dataPathsOverlap({ first: entry.dataPath, second: named }) &&
									!takenOver({ entry, named, throughData }),
							)
							.map(({ lnode }) => lnode)
					: []),
			],
			throughData,
		}),
		subscriber: inDocumentOrder({
			lnodes: [...(extRef.ln ? (lnodesByLogicalNode.get(extRef.ln.id) ?? []) : []), ...subscribing],
			throughData,
		}),
	}
}

/** The data path an ExtRef names: its data object then its data attribute, split at the dots; none when it names no data object. */
function dataNamedBy(extRef: IedNode<'ExtRef'>): readonly string[] | undefined {
	const attributes = readAttributes({ record: extRef.record, defaults: 'none' })
	const dataObject = attributes[DATA_OBJECT_ATTRIBUTE]
	if (!dataObject) return undefined
	const dataAttribute = attributes[DATA_ATTRIBUTE_ATTRIBUTE]
	return [...dataObject.split('.'), ...(dataAttribute ? dataAttribute.split('.') : [])]
}

/**
 * Whether the data the ExtRef names, below the logical node the LNode is mapped to as a whole, are mapped by the LNode
 * to another logical node or another path: a `DOS`, `SDS` or `DAS` whose default data is that data or holds it. A record
 * taking a data attribute elsewhere leaves the data object as it is.
 */
function redirectedAway(params: {
	redirected: readonly ImplementedData[]
	named: readonly string[] | undefined
	lnode: Scl.Ref<'LNode'>
}): boolean {
	const { redirected, named, lnode } = params
	return (
		named !== undefined &&
		redirected.some(
			(entry) =>
				entry.lnode.id === lnode.id && pathStartsWith({ path: named, prefix: entry.dataPath }),
		)
	)
}

/**
 * Whether a deeper record of the same LNode maps the data the ExtRef names: the data of the LNode the ExtRef's data stands
 * for, below the entry's own, are implemented by the record below (a `DAS` under a `DOS`), which then decides alone.
 */
function takenOver(params: {
	entry: ImplementedData
	named: readonly string[]
	throughData: LNodesThroughData
}): boolean {
	const { entry, named, throughData } = params
	const below = pathStartsWith({ path: named, prefix: entry.dataPath })
		? [...entry.lnodeDataPath, ...named.slice(entry.dataPath.length)]
		: entry.lnodeDataPath
	return (throughData.mappingsOfLNode.get(entry.lnode.id) ?? []).some(
		(other) =>
			other.lnodeDataPath.length > entry.lnodeDataPath.length &&
			pathStartsWith({ path: below, prefix: other.lnodeDataPath }),
	)
}

/** The LNodes once each (one on both lists, as a whole and through its data), in the order of the process section. */
// dialecte-allow duplicate-read: a name resemblance; it orders LNode refs by their position in the process section the call holds
function inDocumentOrder(params: {
	lnodes: readonly Scl.Ref<'LNode'>[]
	throughData: LNodesThroughData
}): Scl.Ref<'LNode'>[] {
	const { lnodes, throughData } = params
	const once = [...new Map(lnodes.map((lnode) => [lnode.id, lnode] as const)).values()]
	return once.sort(
		(first, second) =>
			(throughData.positionOf.get(first.id) ?? 0) - (throughData.positionOf.get(second.id) ?? 0),
	)
}
