import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'

import type { Config } from '@/v2019C1/config'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** The minimum project files the IED of that name requires, each as `<fileUuid> <version> <revision>`, in document order. */
export async function entriesOf(params: {
	query: Core.Query<Config>
	iedName: string
}): Promise<string[]> {
	const { query, iedName } = params
	const [ied] = await query.findByAttributes({ tagName: 'IED', attributes: { name: iedName } })
	if (!ied) return []
	// the IED's children, then each wrapper's, as the document orders them
	const wrappers = await query.getChildren(ied, 'MinRequestedSCDFiles')
	const entries: Core.TrackedRecord<Config, 'MinRequestedSCDFile'>[] = []
	for (const wrapper of wrappers) {
		const children = await query.getChildren(wrapper, 'MinRequestedSCDFile')
		entries.push(...children)
	}
	return entries.map(function lineOf(record) {
		const fileUuid = readAttribute({ record, name: 'fileUuid', defaults: 'none' })
		const version = readAttribute({ record, name: 'version', defaults: 'none' })
		const revision = readAttribute({ record, name: 'revision', defaults: 'none' })
		return [fileUuid, version, revision].join(' ')
	})
}

/**
 * The `MinRequestedSCDFile` nodes of every instance tree of the report, whatever their change: read from the report's
 * diff nodes, not from the document's records as the hook that stamps the entry reads them.
 */
export function minRequestedNodesOf(report: DiffReport): DiffNode[] {
	return report.instances.flatMap((instance) => nodesOf({ node: instance.tree }))
}

function nodesOf(params: { node: DiffNode }): DiffNode[] {
	const { node } = params
	const own = node.tagName === 'MinRequestedSCDFile' ? [node] : []
	return [...own, ...node.children.flatMap((child) => nodesOf({ node: child }))]
}

/** Each group of the report decided by the action it suggests. */
export function asSuggested(report: DiffReport): DecisionMap {
	return new Map(allGroups(report).map((group) => [group.id, group.suggestedAction]))
}
