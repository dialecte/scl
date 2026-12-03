import { PROCESS_SECTION_SELECT } from '../constants/process-section.constants'
import { SIGNAL_FURTHER_TARGET_TAGS } from '../constants/signal-pairs.constants'
import { nativeSectionNodesOf } from './section-nodes'

import {
	MAPPED_DATA_PARENT_TAG_SET,
	MAPPED_DATA_TAGS,
} from '@/v2019C1/constants/element-tags.constants'
import { SIGNAL_TAG_NAMES } from '@/v2019C1/extensions/reference/constants/path-extraction'
import { buildPathFromAncestry } from '@/v2019C1/extensions/reference/query/build/path-segment'
import { collectWithAncestry } from '@/v2019C1/extensions/reference/query/find/collect-with-ancestry'
import { readAttribute } from '@/v2019C1/helpers'

import type { ProcessSection } from './process-section.types'
import type { SectionNode } from './section-node.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Reads the process section once: every substation, line, process and function template, whatever
 * their depth (an LNode sits at many of them), and from it every map a dataflow query needs. Vendor
 * payload is left out, whatever its tag.
 */
export async function readProcessSection(query: Core.Query<Config>): Promise<ProcessSection> {
	const collected = await collectWithAncestry(query, {
		select: PROCESS_SECTION_SELECT,
	})
	const lnodes = new Map<string, SectionNode<'LNode'>>()
	const specNamings = new Map<string, Core.AnyRawRecord>()
	const holderOfSignal = new Map<string, SectionNode<'LNode'>>()
	const signals = new Map<string, SectionNode<'SourceRef' | 'ControlRef'>>()
	const uuidsByTag = new Map<string, Set<string>>()
	const mappedDataChildren = new Map<string, SectionNode<'DOS' | 'SDS' | 'DAS'>[]>()
	const mappedDataOfLNode = new Map<string, SectionNode<'DOS' | 'SDS' | 'DAS'>[]>()

	const nodes = nativeSectionNodesOf(collected)
	for (const node of nodes) {
		const { record, ancestry } = node
		const nearestLNode = ancestry.findLast((ancestor) => ancestor.tagName === 'LNode')
		if (SIGNAL_FURTHER_TARGET_TAGS.has(record.tagName)) {
			const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
			if (uuid)
				uuidsByTag.set(record.tagName, (uuidsByTag.get(record.tagName) ?? new Set()).add(uuid))
		}
		if (MAPPED_DATA_TAGS.some((tagName) => tagName === record.tagName)) {
			const parent = ancestry.findLast(
				(ancestor) =>
					ancestor.tagName === 'LNode' || MAPPED_DATA_PARENT_TAG_SET.has(ancestor.tagName),
			)
			const data = node as SectionNode<'DOS' | 'SDS' | 'DAS'>
			if (parent) {
				const siblings = mappedDataChildren.get(parent.id) ?? []
				siblings.push(data)
				mappedDataChildren.set(parent.id, siblings)
			}
			if (nearestLNode) {
				const ofLNode = mappedDataOfLNode.get(nearestLNode.id) ?? []
				ofLNode.push(data)
				mappedDataOfLNode.set(nearestLNode.id, ofLNode)
			}
		}
		if (record.tagName === 'LNode') lnodes.set(record.id, node as SectionNode<'LNode'>)
		if (record.tagName === 'LNodeSpecNaming' && nearestLNode) {
			specNamings.set(nearestLNode.id, record)
		}
		const holder = nearestLNode && lnodes.get(nearestLNode.id)
		if (SIGNAL_TAG_NAMES.has(record.tagName) && holder) {
			holderOfSignal.set(record.id, holder)
			signals.set(record.id, node as SectionNode<'SourceRef' | 'ControlRef'>)
		}
	}

	const indexes = indexLNodes({ lnodes, specNamings })
	return {
		...indexes,
		nodes,
		lnodes,
		uuidsByTag,
		signals,
		holderOfSignal,
		mappedDataChildren,
		mappedDataOfLNode,
	}
}

/** The LNodes by uuid and by path; an LNode is named by its specified naming once an IED is assigned to it. */
function indexLNodes(params: {
	lnodes: ReadonlyMap<string, SectionNode<'LNode'>>
	specNamings: ReadonlyMap<string, Core.AnyRawRecord>
}): Pick<ProcessSection, 'lnodeByUuid' | 'lnodeByPath'> {
	const { lnodes, specNamings } = params
	const lnodeByUuid = new Map<string, SectionNode<'LNode'>>()
	const lnodeByPath = new Map<string, SectionNode<'LNode'>>()
	for (const lnode of lnodes.values()) {
		const uuid = readAttribute({ record: lnode.record, name: 'uuid', defaults: 'none' })
		if (uuid) lnodeByUuid.set(uuid, lnode)
		const path = buildPathFromAncestry({
			record: lnode.record,
			ancestry: lnode.ancestry,
			specNamings,
		})
		// the last of a path wins, as when a file is imported
		if (path) lnodeByPath.set(path.path, lnode)
	}
	return { lnodeByUuid, lnodeByPath }
}
