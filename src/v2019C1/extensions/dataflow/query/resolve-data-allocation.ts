import { MAPPED_NAME_REFS } from '@/v2019C1/extensions/reference/constants'
import { isUnassignedLNode } from '@/v2019C1/extensions/reference/query/resolve/read-implementations'
import { resolveMappedDataFrom } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-data-from'
import { readAttributes } from '@/v2019C1/helpers'

import type { DanglingLink } from '../dataflow.types'
import type { DataflowContext } from './dataflow-context.types'
import type { ProcessSection } from './process-section.types'
import type { MappedDataNode, SideAllocation, SignalData } from './resolve-data-allocation.types'
import type { SectionNode } from './section-node.types'
import type { MappedDataSource } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-data-from.types'
import type {
	LogicalNodeIndex,
	MappedLNode,
} from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes.types'

/**
 * The IED an LNode is allocated to for the data a signal names on it, and the `mappedLnUuid` it read that names no logical
 * node. The data decides first: the deepest `DAS`, `SDS` or `DOS` matching the data the signal names that maps it itself
 * (a mapping naming nothing decides alone, the side is then unallocated), over the LNode's own mapping. Without such data
 * the LNode's mapping decides; an LNode assigned to no IED and mapped by neither is allocated to the one IED all its data
 * name, none when they name several.
 */
export async function resolveSideAllocation(params: {
	lnode: SectionNode<'LNode'>
	data: SignalData | undefined
	context: DataflowContext
}): Promise<SideAllocation> {
	const { lnode, data, context } = params
	const section = await context.processSection()
	const index = await context.logicalNodeIndex()
	const mapped = await context.mappedProcessLNodes()

	const chain = matchedDataChain({ lnode, data, section })
	const lnodeDangling = lnodeUuidDangling({ lnode, index })
	const deciding = chain.findLast((node) => namesImplementation(node))
	const chainDangling = chain.flatMap((node) => brokenMappedUuid({ node, index }))
	if (deciding) {
		const ln = await implementerOfData({ node: deciding, index, mapped })
		return { ied: ln?.ied, dangling: [...chainDangling, ...lnodeDangling] }
	}
	const own = mapped.get(lnode.record.id)?.ied
	if (own || !isUnassignedLNode({ lnode: lnode.record })) {
		return { ied: own, dangling: [...chainDangling, ...lnodeDangling] }
	}
	return {
		ied: await iedOfAllData({ lnode, section, index, mapped }),
		dangling: [...chainDangling, ...lnodeDangling],
	}
}

/**
 * The `DOS`, then the `SDS` and the `DAS` below it, that the data a signal names runs through, outermost first: the
 * matching prefix, possibly empty. A data object `PhV.phsA` is the `DOS` `PhV` and its `SDS` `phsA`; the first segment of
 * a data attribute (`cVal` of `cVal.mag.f`) is the `DAS` below the last of them, the segments after it (the members of a
 * structured attribute) have no element and are ignored. An indexed record answers to its name.
 */
function matchedDataChain(params: {
	lnode: SectionNode<'LNode'>
	data: SignalData | undefined
	section: ProcessSection
}): MappedDataNode[] {
	const { lnode, data, section } = params
	if (!data?.doName) return []
	const attributeName = data.daName?.split('.')[0]
	const wanted = [
		...data.doName
			.split('.')
			.map((name, position) => ({ name, tagName: position === 0 ? 'DOS' : 'SDS' })),
		...(attributeName ? [{ name: attributeName, tagName: 'DAS' }] : []),
	]
	const chain: MappedDataNode[] = []
	let parentId = lnode.record.id
	for (const { name, tagName } of wanted) {
		const found = (section.mappedDataChildren.get(parentId) ?? []).find(
			(child) =>
				child.record.tagName === tagName &&
				readAttributes({ record: child.record, defaults: 'none' }).name === name,
		)
		if (!found) break
		chain.push(found)
		parentId = found.record.id
	}
	return chain
}

/** Whether a record maps its data itself: by the uuid of the logical node, or by a name. */
function namesImplementation(node: MappedDataNode): boolean {
	return (
		mappedAttributesOf(node).mappedLnUuid !== undefined ||
		mappedAttributesOf(node).mappedName !== undefined
	)
}

function mappedAttributesOf(node: MappedDataNode): { mappedLnUuid?: string; mappedName?: string } {
	const names = MAPPED_NAME_REFS.get(node.record.tagName)
	if (!names) return {}
	const attributes = readAttributes({ record: node.record, defaults: 'none' })
	return {
		mappedLnUuid: attributes[names.uuid] || undefined,
		mappedName: attributes[names.path] || undefined,
	}
}

/** The `mappedLnUuid` a record writes that names no logical node of the document. */
function brokenMappedUuid(params: {
	node: MappedDataNode
	index: LogicalNodeIndex
}): DanglingLink[] {
	const { node, index } = params
	const { mappedLnUuid } = mappedAttributesOf(node)
	const attribute = MAPPED_NAME_REFS.get(node.record.tagName)?.uuid
	if (!mappedLnUuid || !attribute || index.byUuid.has(mappedLnUuid)) return []
	return [{ element: node.ref, attribute, value: mappedLnUuid }]
}

/** The `lnUuid` of an LNode that names no logical node of the document. */
function lnodeUuidDangling(params: {
	lnode: SectionNode<'LNode'>
	index: LogicalNodeIndex
}): DanglingLink[] {
	const { lnode, index } = params
	const { lnUuid } = readAttributes({ record: lnode.record, defaults: 'none' })
	return lnUuid && !index.byUuid.has(lnUuid)
		? [{ element: lnode.ref, attribute: 'lnUuid', value: lnUuid }]
		: []
}

/**
 * The logical node implementing a record that maps its data, by the rules of `resolveMappedDataFrom` read in memory: its
 * `mappedLnUuid`, else its absolute name, else (a name inside the logical node) the one its LNode is mapped to.
 */
async function implementerOfData(params: {
	node: MappedDataNode
	index: LogicalNodeIndex
	mapped: ReadonlyMap<string, MappedLNode>
}): Promise<MappedLNode | undefined> {
	const { node, index, mapped } = params
	const source: MappedDataSource<MappedDataNode, MappedLNode> = {
		async readNode(candidate) {
			const attributes = readAttributes({ record: candidate.record, defaults: 'none' })
			const { mappedLnUuid, mappedName } = mappedAttributesOf(candidate)
			return { name: attributes.name, ix: attributes.ix, mappedName, mappedLnUuid }
		},
		async findLNodeLn(candidate) {
			const lnode = candidate.ancestry.findLast((ancestor) => ancestor.tagName === 'LNode')
			return lnode && mapped.get(lnode.id)
		},
		async findLnByUuid(uuid) {
			return index.byUuid.get(uuid)
		},
		async findLnByPath(path) {
			return index.byPath.get(path)
		},
	}
	const { mappedData } = await resolveMappedDataFrom(source, { node })
	return mappedData?.origin === 'own' ? mappedData.ln : undefined
}

/** The one IED the data of an LNode that map themselves all name; none when they name none or several. */
async function iedOfAllData(params: {
	lnode: SectionNode<'LNode'>
	section: ProcessSection
	index: LogicalNodeIndex
	mapped: ReadonlyMap<string, MappedLNode>
}): Promise<SideAllocation['ied']> {
	const { lnode, section, index, mapped } = params
	const ieds = new Map<string, MappedLNode['ied']>()
	for (const node of section.mappedDataOfLNode.get(lnode.record.id) ?? []) {
		if (!namesImplementation(node)) continue
		const implementer = await implementerOfData({ node, index, mapped })
		if (implementer) ieds.set(implementer.ied.id, implementer.ied)
	}
	return ieds.size === 1 ? [...ieds.values()][0] : undefined
}
