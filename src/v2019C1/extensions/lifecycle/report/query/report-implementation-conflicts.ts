import { LOGICAL_NODE_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { createDataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context'
import { readDataTypes } from '@/v2019C1/extensions/dataflow/query/read-data-types'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readEngineeringLost } from '@/v2019C1/extensions/lifecycle/layers/ied/engineering-lost'
import { groupNodes } from '@/v2019C1/extensions/lifecycle/layers/ied/group-nodes'
import { readSpecificationPairs } from '@/v2019C1/extensions/lifecycle/layers/ied/read-specification-pairs'
import {
	findSpecificationMismatches,
	logicalNodeReadBy,
	specificationConflictOf,
} from '@/v2019C1/extensions/lifecycle/layers/ied/specification-satisfaction'

import type {
	ReportImplementationConflictsParams,
	WrittenLogicalNode,
} from './report-implementation-conflicts.types'
import type { Config } from '@/v2019C1/config'
import type { DataTypes } from '@/v2019C1/extensions/data-model/query/data-types.types'
import type { DataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type {
	ImplementationConflicts,
	SpecificationConflict,
	SpecificationMismatch,
} from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'
import type { ImplementingLogicalNode } from '@/v2019C1/extensions/lifecycle/layers/ied/specification-satisfaction.types'
import type * as Core from '@dialecte/core'

/**
 * What an IED update leaves short of what the project specifies, and the system engineering it loses, once its groups
 * are accepted, each with the groups bringing it; absent when neither lists anything. One dataflow context of the
 * project, read lazily, serves both: the process section, the logical nodes and the data types for the specification
 * check, the IED section and the supervisions for what is lost.
 */
export async function reportImplementationConflicts(
	query: Core.Query<Config>,
	params: ReportImplementationConflictsParams,
): Promise<ImplementationConflicts | undefined> {
	const { report, sourceQuery } = params
	const context = createDataflowContext(query)
	const specifications = await reportSpecifications({ report, sourceQuery, context })
	const lost = await readEngineeringLost({ context, report })
	if (specifications.length === 0 && lost.length === 0) return undefined
	return { specifications, lost }
}

/**
 * The LNodes an IED update leaves short of what they specify: the check run on the project as it stands and on the
 * project as the update would leave it, and only the mismatches present after and absent before listed. A logical node
 * the update retypes or reclasses is read on the newer file's side (its class from the class change, its type, in the
 * newer file's data types, from the type change); any other is the project's, and so is what an LNode specifies (an
 * IED update never writes it). Each mismatch brings the group of the logical node it reads; an LNode reaching no
 * logical node the update retypes or reclasses is not read. Nothing is read when the update retypes or reclasses none;
 * otherwise the reads of the project's check, and the newer file's data types once.
 */
async function reportSpecifications(
	params: ReportImplementationConflictsParams & { context: DataflowContext },
): Promise<SpecificationConflict[]> {
	const { report, sourceQuery, context } = params
	const written = writtenLogicalNodesOf(report)
	if (written.size === 0) return []
	const { pairs, logicalNodes, types } = await readSpecificationPairs({
		context,
		keep: (reached) => reached.some((logicalNode) => written.has(logicalNode.ln.id)),
	})
	if (!types) return []
	const sourceTypes = await readDataTypes(sourceQuery)
	const after = afterUpdate({ logicalNodes, written, types, sourceTypes })
	const groupOrder = new Map(allGroups(report).map((group, position) => [group.id, position]))
	return pairs.flatMap(function conflictOf(pair): SpecificationConflict[] {
		const before = findSpecificationMismatches({ pair, logicalNodes, specifiedTypes: types })
		const brought = findSpecificationMismatches({
			pair,
			logicalNodes: after,
			specifiedTypes: types,
		}).filter((mismatch) => !before.some((held) => sameMismatch({ mismatch, held })))
		if (brought.length === 0) return []
		const groupIds = [
			...new Set(
				brought.flatMap(function groupOf(mismatch): string[] {
					const read = logicalNodeReadBy({ pair, mismatch })
					const groupId = read ? after.get(read)?.groupId : undefined
					return groupId ? [groupId] : []
				}),
			),
		].sort((groupId, other) => (groupOrder.get(groupId) ?? 0) - (groupOrder.get(other) ?? 0))
		return [specificationConflictOf({ pair, mismatches: brought, groupIds })]
	})
}

/**
 * The logical nodes of the project an update writes another class or type for, by project id: a paired `LN` / `LN0`
 * whose class the newer file changes (an attribute change) or whose type's content it changes (a type change), with
 * the group holding it. A removed logical node is out (its LNodes are released), an added one is not the project's.
 */
function writtenLogicalNodesOf(report: DiffReport): ReadonlyMap<string, WrittenLogicalNode> {
	const written = new Map<string, WrittenLogicalNode>()
	const groups = allGroups(report)
	// a node decided in a group of its own is that group's, not the one of a node holding it
	const apart = new Set(groups.flatMap((group) => [group.primary, ...group.companions]))
	for (const group of groups) {
		const nodes = groupNodes({ group, wanted: isRetypedOrReclassed, apart })
		for (const node of nodes) {
			const id = node.instanceRef?.id
			if (!id || written.has(id)) continue
			const lnClass = node.attributeChanges?.find((change) => change.name === 'lnClass')
			const lnType = node.typeChanges?.find((change) => change.name === 'lnType')
			written.set(id, {
				...(lnClass?.after ? { lnClass: lnClass.after } : {}),
				...(lnType ? { lnType: { after: lnType.after } } : {}),
				groupId: group.id,
			})
		}
	}
	return written
}

/** A paired logical node whose class or type the newer file changes. */
function isRetypedOrReclassed(node: DiffNode): boolean {
	if (!LOGICAL_NODE_TAG_SET.has(node.tagName) || node.change !== 'modified') return false
	return (
		Boolean(node.attributeChanges?.some((change) => change.name === 'lnClass')) ||
		Boolean(node.typeChanges?.some((change) => change.name === 'lnType'))
	)
}

/**
 * The logical nodes as the update would leave them: one it writes takes its new class, and its new type read in the
 * newer file's data types when the type changes; its type stays the project's, read in the project's data types,
 * otherwise. Every other logical node as the project holds it.
 */
function afterUpdate(params: {
	logicalNodes: ReadonlyMap<string, ImplementingLogicalNode>
	written: ReadonlyMap<string, WrittenLogicalNode>
	types: DataTypes
	sourceTypes: DataTypes
}): ReadonlyMap<string, ImplementingLogicalNode> {
	const { logicalNodes, written, types, sourceTypes } = params
	return new Map(
		[...logicalNodes].map(function sideOf([id, project]): [string, ImplementingLogicalNode] {
			const change = written.get(id)
			if (!change) return [id, project]
			return [
				id,
				{
					lnClass: change.lnClass ?? project.lnClass,
					...(change.lnType
						? { lnType: change.lnType.after, types: sourceTypes }
						: { lnType: project.lnType, types }),
					groupId: change.groupId,
				},
			]
		}),
	)
}

/** Two mismatches equal by value: the same kind, and the same refs, names and paths. */
function sameMismatch(params: {
	mismatch: SpecificationMismatch
	held: SpecificationMismatch
}): boolean {
	const { mismatch, held } = params
	switch (mismatch.kind) {
		case 'ln-class':
			return (
				held.kind === 'ln-class' &&
				held.specified === mismatch.specified &&
				held.implemented === mismatch.implemented
			)
		case 'data-missing':
			return (
				held.kind === 'data-missing' &&
				held.data.id === mismatch.data.id &&
				held.logicalNode.id === mismatch.logicalNode.id &&
				samePath({ path: held.dataPath, other: mismatch.dataPath })
			)
		case 'type-data-missing':
			return (
				held.kind === 'type-data-missing' &&
				held.lnType === mismatch.lnType &&
				held.specifiedOn?.id === mismatch.specifiedOn?.id &&
				samePath({ path: held.dataPath, other: mismatch.dataPath })
			)
	}
}

function samePath(params: { path: readonly string[]; other: readonly string[] }): boolean {
	const { path, other } = params
	return (
		path.length === other.length && path.every((segment, position) => segment === other[position])
	)
}
