import { BAY1_P1 } from './ied-vendor-private-test-steps.constants'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'

import type {
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

/** The update of BAY1_P1 from the case's ICD, imported as P1.icd. */
export async function updateOf(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
}) {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return { verb: 'ied', sourceQuery, ref, anchor, targetInstance: BAY1_P1 } as const
}

/** A node and every node under it. */
export function nodesOf(node: DiffNode): DiffNode[] {
	return [node, ...node.children.flatMap(nodesOf)]
}

/** The same decision on every group of the report. */
export function everyGroup(params: {
	report: DiffReport
	decision: 'accept' | 'skip'
}): DecisionMap {
	return new Map(
		params.report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, params.decision] as const),
	)
}

/** Every node of every instance tree of the report. */
export function treeNodesOf(params: { report: DiffReport }): DiffNode[] {
	return params.report.instances.flatMap((instance) => nodesOf(instance.tree))
}

/** Every node of the companions of every group of the report. */
export function companionNodesOf(params: { report: DiffReport }): DiffNode[] {
	return params.report.instances
		.flatMap((instance) => instance.groups)
		.flatMap((group) => group.companions.flatMap(nodesOf))
}
