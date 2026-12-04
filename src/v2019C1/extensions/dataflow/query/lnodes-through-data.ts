import { mappedAttributesOf, mappedDataSourceOf } from './mapped-data-source'

import { isUnassignedLNode } from '@/v2019C1/extensions/reference/query/resolve/read-implementations'
import { resolveMappedDataFrom } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-data-from'

import type { DataflowContext } from './dataflow-context.types'
import type {
	ImplementedData,
	Implementation,
	LNodesThroughData,
} from './lnodes-through-data.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The LNodes of the process section turned around through the data mapping: for each logical node, the LNodes whose
 * `DOS`, `SDS` or `DAS` it implements (the data they map themselves), those mapped to it as a whole whose data are mapped
 * elsewhere, and the LNodes assigned to no IED some data of which it implements. A mapping naming no logical node, or one
 * inside a vendor `Private`, adds nothing. Read from the process section and the LNode mapping the call holds.
 */
// dialecte-allow duplicate-read: a name resemblance; it turns the LNodes around through their data records in memory, the others read the store or write the records
export async function readLNodesThroughData(params: {
	context: DataflowContext
}): Promise<LNodesThroughData> {
	const { section, implementations } = await readImplementations(params)
	const implementedBy = groupByKey({
		items: implementations.map((entry) => ({
			key: entry.implementing,
			value: dataOf({ entry, dataPath: entry.dataPath }),
		})),
	})
	const mappingsOfLNode = groupByKey({
		items: implementations.map((entry) => ({
			key: entry.lnode.id,
			value: dataOf({ entry, dataPath: entry.dataPath }),
		})),
	})
	const redirectedFrom = groupByKey({
		items: implementations.flatMap((entry) =>
			entry.defaultLn
				? [
						{
							key: entry.defaultLn,
							value: dataOf({ entry, dataPath: entry.lnodeDataPath }),
						},
					]
				: [],
		),
	})
	const unassigned = groupByKey({
		items: implementations.flatMap((entry) =>
			entry.assigned ? [] : [{ key: entry.implementing, value: entry.lnode }],
		),
	})
	return {
		implementedBy,
		redirectedFrom,
		unassignedByLogicalNode: unassigned,
		mappingsOfLNode,
		positionOf: new Map([...section.lnodes.keys()].map((id, position) => [id, position])),
	}
}

/** The data mappings of the LNodes that map themselves, resolved against the process section the call holds. */
async function readImplementations(params: { context: DataflowContext }) {
	const { context } = params
	const section = await context.processSection()
	const index = await context.logicalNodeIndex()
	const mapped = await context.mappedProcessLNodes()
	const source = mappedDataSourceOf({ section, index, mapped })
	const implementations: Implementation[] = []
	for (const lnode of section.lnodes.values()) {
		const ref: Scl.Ref<'LNode'> = { tagName: 'LNode', id: lnode.record.id }
		const assigned = !isUnassignedLNode({ lnode: lnode.record })
		for (const node of section.mappedDataOfLNode.get(lnode.record.id) ?? []) {
			const { mappedLnUuid, mappedName } = mappedAttributesOf(node)
			if (mappedLnUuid === undefined && mappedName === undefined) continue
			const { mappedData, defaultData } = await resolveMappedDataFrom(source, { node })
			if (mappedData?.origin !== 'own') continue
			const implementing = mappedData.ln.ln.id
			implementations.push({
				lnode: ref,
				assigned,
				implementing,
				dataPath: mappedData.dataPath,
				lnodeDataPath: defaultData?.dataPath ?? [],
				defaultLn: defaultData?.ln?.ln.id,
			})
		}
	}
	return { section, implementations }
}

/** The LNode and data an implementation record stands for, under the data path given. */
function dataOf(params: { entry: Implementation; dataPath: readonly string[] }): ImplementedData {
	const { entry, dataPath } = params
	return { lnode: entry.lnode, dataPath, lnodeDataPath: entry.lnodeDataPath }
}

/** Whether a data path starts with another: the data a mapping covers, as far as it goes. */
export function pathStartsWith(params: {
	path: readonly string[]
	prefix: readonly string[]
}): boolean {
	const { path, prefix } = params
	return (
		prefix.length <= path.length && prefix.every((segment, position) => segment === path[position])
	)
}

/** Whether one data path is the other or inside it: the data a mapping and a signal name overlap. */
export function dataPathsOverlap(params: {
	first: readonly string[]
	second: readonly string[]
}): boolean {
	const { first, second } = params
	const shared = Math.min(first.length, second.length)
	return first.slice(0, shared).every((segment, position) => segment === second[position])
}

/** The values given each under their key, in the order given. */
function groupByKey<GenericValue>(params: {
	items: readonly { key: string; value: GenericValue }[]
}): Map<string, GenericValue[]> {
	const grouped = new Map<string, GenericValue[]>()
	for (const { key, value } of params.items) {
		const known = grouped.get(key)
		if (known) known.push(value)
		else grouped.set(key, [value])
	}
	return grouped
}
