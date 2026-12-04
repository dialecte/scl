import { MAPPED_DATA_PARENT_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { MAPPED_NAME_REFS } from '@/v2019C1/extensions/reference/constants'
import { readAttributes } from '@/v2019C1/helpers'

import type { MappedDataSourceParams } from './mapped-data-source.types'
import type { MappedDataNode } from './resolve-data-allocation.types'
import type { MappedDataSource } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-data-from.types'
import type { MappedLNode } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes.types'

/**
 * The data mapping of the process section as `resolveMappedDataFrom` reads it, in memory: a record gives its `mappedLnUuid`
 * and its mapped name, the data record above it (its parent), the logical node its LNode is mapped to, and the logical nodes
 * by uuid and by path come from the index the call holds. Built once per call.
 */
// dialecte-allow duplicate-read: a name resemblance; it reads the data records the call holds in memory, the others reconcile records in the store
export function mappedDataSourceOf(
	params: MappedDataSourceParams,
): MappedDataSource<MappedDataNode, MappedLNode> {
	const { section, index, mapped } = params
	const nodesById = new Map(
		[...section.mappedDataOfLNode.values()].flat().map((node) => [node.record.id, node] as const),
	)
	return {
		async readNode(candidate) {
			const attributes = readAttributes({ record: candidate.record, defaults: 'none' })
			const { mappedLnUuid, mappedName } = mappedAttributesOf(candidate)
			const parent = candidate.ancestry.findLast((ancestor) =>
				MAPPED_DATA_PARENT_TAG_SET.has(ancestor.tagName),
			)
			return {
				name: attributes.name,
				ix: attributes.ix,
				mappedName,
				mappedLnUuid,
				parent: parent && nodesById.get(parent.id),
			}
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
}

/** The `mappedLnUuid` and the mapped name (`mappedDoName` / `mappedDaName`) a record writes. */
export function mappedAttributesOf(node: MappedDataNode): {
	mappedLnUuid?: string
	mappedName?: string
} {
	const names = MAPPED_NAME_REFS.get(node.record.tagName)
	if (!names) return {}
	const attributes = readAttributes({ record: node.record, defaults: 'none' })
	return {
		mappedLnUuid: attributes[names.uuid] || undefined,
		mappedName: attributes[names.path] || undefined,
	}
}
