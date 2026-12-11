import { MAPPED_DATA_PARENT_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { isAssignedToIed } from '@/v2019C1/extensions/data-model/naming/lnode-naming'
import { mappedDataSourceOf } from '@/v2019C1/extensions/dataflow/query/mapped-data-source'
import { readIedKinds } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds'
import { specifiedLNodePath } from '@/v2019C1/extensions/reference/query/build/specified-lnode-path'
import { resolveMappedDataFrom } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-data-from'
import { implementerOf } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	CheckedRecord,
	ReadSpecificationPairsParams,
	SpecificationPairDraft,
	SpecificationPairs,
} from './read-specification-pairs.types'
import type {
	CheckedData,
	ImplementingLogicalNode,
	SpecificationPair,
	SpecifiedType,
} from './specification-satisfaction.types'
import type { DataTypes } from '@/v2019C1/extensions/data-model/query/data-types.types'
import type { MappedDataNode } from '@/v2019C1/extensions/dataflow/query/resolve-data-allocation.types'
import type { SectionNode } from '@/v2019C1/extensions/dataflow/query/section-node.types'
import type { IedKindEntry } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds.types'
import type { MappedDataSource } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-data-from.types'
import type {
	LogicalNodeIndex,
	MappedLNode,
} from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The LNodes of a side to check against what implements them, each with what it specifies and the logical nodes it
 * reaches: an LNode bound to a logical node of a real IED is checked whole (its class, its data a real IED implements,
 * its specified type); one on no IED for the data a mapping (its own, or the one of a DOS or SDS above it) names in a
 * real IED's logical node only; one bound to a specification IED's logical node (the specification itself), one naming
 * a logical node the side lacks, or one on no IED mapping nothing to a real IED, not at all. Data mapped into a
 * specification IED's logical node is never checked, nor reached. Read once each whatever the number of LNodes: the
 * process section; once it holds an LNode, the logical nodes of every IED and the IED kinds; once one is kept, the
 * logical nodes reached (their class and type) and the data types. The data mapping is resolved in memory over the
 * section read.
 */
export async function readSpecificationPairs(
	params: ReadSpecificationPairsParams,
): Promise<SpecificationPairs> {
	const { context, keep } = params
	const section = await context.processSection()
	if (section.lnodes.size === 0) return { pairs: [], logicalNodes: new Map(), types: undefined }
	const index = await context.logicalNodeIndex()
	const kinds = await readIedKinds(context.query)
	const kindById = new Map(kinds.map((entry) => [entry.ied.id, entry]))
	const mapped = new Map(
		[...section.lnodes].flatMap(function implementer([id, lnode]): [string, MappedLNode][] {
			const found = implementerOf({ lnode: lnode.record, index })
			return found ? [[id, found]] : []
		}),
	)
	const source = mappedDataSourceOf({ section, index, mapped })
	const specifiedNamings = specifiedNamingsOf({ nodes: section.nodes })
	const lnodes = [...section.lnodes.values()]
	const all = await Promise.all(
		lnodes.map((lnode) =>
			draftOf({
				lnode,
				bound: mapped.get(lnode.ref.id),
				data: section.mappedDataOfLNode.get(lnode.ref.id) ?? [],
				naming: specifiedNamings.get(lnode.ref.id),
				source,
				index,
				kindById,
			}),
		),
	)
	const drafts = all.filter(
		(draft): draft is SpecificationPairDraft =>
			draft !== undefined && (!keep || keep(draft.reached)),
	)
	if (drafts.length === 0) return { pairs: [], logicalNodes: new Map(), types: undefined }

	const reached = new Map(
		drafts
			.flatMap((draft) => [
				...draft.reached,
				...(draft.specificationLogicalNode ? [draft.specificationLogicalNode] : []),
			])
			.map((logicalNode) => [logicalNode.ln.id, logicalNode.ln]),
	)
	const records = await context.query.getRecords([...reached.values()])
	const types = await context.dataTypes()
	const logicalNodes = logicalNodesOf({ records, types })
	const pairs = drafts.map(function pairOf(draft): SpecificationPair {
		const { reached: _reached, ownLnType, specificationLogicalNode, ...pair } = draft
		const specifiedType = specifiedTypeOf({
			ownLnType,
			specificationLogicalNode,
			logicalNodes,
			types,
		})
		return specifiedType ? { ...pair, specifiedType } : pair
	})
	return { pairs, logicalNodes, types }
}

/** The LNode as the check reads it, before its specified type is known; none when it is not checked. */
async function draftOf(params: {
	lnode: SectionNode<'LNode'>
	bound: MappedLNode | undefined
	data: readonly MappedDataNode[]
	naming: AnyRawRecord | undefined
	source: MappedDataSource<MappedDataNode, MappedLNode>
	index: LogicalNodeIndex
	kindById: ReadonlyMap<string, IedKindEntry>
}): Promise<SpecificationPairDraft | undefined> {
	const { lnode, bound, data, naming, source, index, kindById } = params
	const lnodeAttributes = readAttributes({ record: lnode.record, defaults: 'none' })
	const boundEntry = bound && kindById.get(bound.ied.id)
	if (boundEntry?.kind === 'specification') return undefined
	// an LNode naming a logical node the side lacks is neither implemented nor on no IED
	if (!boundEntry && isAssignedToIed({ iedName: lnodeAttributes.iedName })) return undefined

	const resolved = await Promise.all(data.map((node) => resolveMappedDataFrom(source, { node })))
	const checked = data.flatMap(function checkedOf(node, position): CheckedRecord[] {
		const mappedData = resolved[position]?.mappedData
		// only the data a real IED implements: a specification IED's logical node implements nothing, whoever maps into
		// it (on no IED, the mapping is the record's own or the one of the DOS or SDS above it)
		if (!mappedData || kindById.get(mappedData.ln.ied.id)?.kind !== 'implemented') return []
		const { ln: implementer, dataPath, origin } = mappedData
		return [{ node, implementer, dataPath, own: origin === 'own' }]
	})
	if (!boundEntry && checked.length === 0) return undefined

	const namingAttributes = naming && readAttributes({ record: naming, defaults: 'none' })
	const specifiedClass = namingAttributes?.sLnClass || undefined
	const specificationLogicalNode = specificationLogicalNodeOf({ namingAttributes, index, kindById })
	return {
		lnode: { tagName: 'LNode', id: lnode.ref.id },
		...(bound && boundEntry
			? {
					bound: {
						logicalNode: { tagName: bound.ln.tagName, id: bound.ln.id },
						ied: bound.ied,
						iedName: boundEntry.name,
					},
				}
			: {}),
		...(specifiedClass ? { specifiedClass } : {}),
		data: checked.map(checkedDataOf),
		reached: [
			...(bound && boundEntry ? [bound] : []),
			...checked.map((record) => record.implementer),
		],
		ownLnType: lnodeAttributes.lnType || undefined,
		specificationLogicalNode,
	}
}

/** A data record as the check reads it: its ref, the data records above it, what implements it. */
function checkedDataOf(record: CheckedRecord): CheckedData {
	const { node, implementer, dataPath, own } = record
	return {
		data: { tagName: node.ref.tagName, id: node.ref.id },
		above: node.ancestry
			.filter((ancestor) => MAPPED_DATA_PARENT_TAG_SET.has(ancestor.tagName))
			.map((ancestor) => ancestor.id),
		mappedData: {
			logicalNode: { tagName: implementer.ln.tagName, id: implementer.ln.id },
			dataPath,
			...(own ? { own: true } : {}),
		},
	}
}

/** The logical node of a specification IED a specified naming names (`sIedName` and `sLnClass` needed). */
function specificationLogicalNodeOf(params: {
	namingAttributes: Readonly<Record<string, string | undefined>> | undefined
	index: LogicalNodeIndex
	kindById: ReadonlyMap<string, IedKindEntry>
}): MappedLNode | undefined {
	const { namingAttributes, index, kindById } = params
	const path = namingAttributes
		? specifiedLNodePath({ specifiedAttributes: namingAttributes })
		: null
	const logicalNode = path ? index.byPath.get(path) : undefined
	return logicalNode && kindById.get(logicalNode.ied.id)?.kind === 'specification'
		? logicalNode
		: undefined
}

/** The `LNodeSpecNaming` of each LNode of the section, by LNode id. */
function specifiedNamingsOf(params: {
	nodes: readonly SectionNode[]
}): ReadonlyMap<string, AnyRawRecord> {
	return new Map(
		params.nodes.flatMap(function namingOf(node): [string, AnyRawRecord][] {
			if (node.record.tagName !== 'LNodeSpecNaming') return []
			const lnode = node.ancestry.findLast((ancestor) => ancestor.tagName === 'LNode')
			return lnode ? [[lnode.id, node.record]] : []
		}),
	)
}

/** Each logical node read, by id: its class and type, read in `types`. */
function logicalNodesOf(params: {
	records: readonly (AnyRawRecord | undefined)[]
	types: DataTypes
}): ReadonlyMap<string, ImplementingLogicalNode> {
	const { records, types } = params
	return new Map(
		records.flatMap(function logicalNodeOf(record): [string, ImplementingLogicalNode][] {
			if (!record) return []
			const { lnClass, lnType } = readAttributes({ record, defaults: 'none' })
			// a logical node without a class implements nothing to compare
			if (!lnClass) return []
			return [[record.id, { lnClass, lnType: lnType || undefined, types }]]
		}),
	)
}

/**
 * The type an LNode specifies: its own `lnType` when the side holds it, else the type of the specification IED's
 * logical node its specified naming names, when the side holds it.
 */
function specifiedTypeOf(params: {
	ownLnType: string | undefined
	specificationLogicalNode: MappedLNode | undefined
	logicalNodes: ReadonlyMap<string, ImplementingLogicalNode>
	types: DataTypes
}): SpecifiedType | undefined {
	const { ownLnType, specificationLogicalNode, logicalNodes, types } = params
	if (ownLnType && types.lnodeTypesById.has(ownLnType)) return { lnType: ownLnType }
	if (!specificationLogicalNode) return undefined
	const { ln } = specificationLogicalNode
	const lnType = logicalNodes.get(ln.id)?.lnType
	if (!lnType || !types.lnodeTypesById.has(lnType)) return undefined
	return { lnType, specifiedOn: { tagName: ln.tagName, id: ln.id } }
}
