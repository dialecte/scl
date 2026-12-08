import { CLEANUP_SERVICE_TAG_SET } from '../constants/data-cleanup.constants'
import { UNUSED_DATA_SECTION_SELECT } from '../constants/unused-data-section.constants'
import { iedNodeOf } from './ied-section'
import { nativeSectionNodesOf } from './section-nodes'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { collectWithAncestry } from '@/v2019C1/extensions/reference/query/find/collect-with-ancestry'

import type { CleanupServiceTag } from './data-cleanup-capability.types'
import type { IedNode } from './ied-section.types'
import type { UnusedDataSection } from './unused-data-section.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** Reads publisher data and capabilities needed only by unused-data cleanup. */
export async function readUnusedDataSection(query: Core.Query<Config>): Promise<UnusedDataSection> {
	const collected = await collectWithAncestry(query, { select: UNUSED_DATA_SECTION_SELECT })
	const dataSets: IedNode<'DataSet'>[] = []
	const fcdas: IedNode<'FCDA'>[] = []
	const services: IedNode<CleanupServiceTag>[] = []
	const logControls: IedNode<'LogControl'>[] = []
	for (const sectionNode of nativeSectionNodesOf(collected)) {
		const node = iedNodeOf(sectionNode)
		if (!node) continue
		if (node.record.tagName === 'DataSet') dataSets.push(node as IedNode<'DataSet'>)
		if (node.record.tagName === 'FCDA') fcdas.push(node as IedNode<'FCDA'>)
		if (node.record.tagName === 'LogControl') logControls.push(node as IedNode<'LogControl'>)
		if (CLEANUP_SERVICE_TAG_SET.has(node.record.tagName))
			services.push(node as IedNode<CleanupServiceTag>)
	}
	const ieds = collected.records.filter((record) => record.tagName === IED_TAG)
	return { dataSets, fcdas, services, ieds, logControls }
}
