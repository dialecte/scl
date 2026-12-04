import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'
import { BAY1_P1 } from './ied.system-settings.test.constants'

import type { DataSetEntriesCase } from './ied.data-set-entries.test-cases.types'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// What the report lists of the data set entries, `<change> <reason or ->`.
function entriesOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.tagName === 'FCDA' && node.change !== 'unchanged'
			? [
					`${node.change} ${node.reason ?? '-'}${node.requiresDecision ? ` ! ${node.requiresDecision}` : ''}`,
				]
			: []),
		...entriesOf(node.children),
	])
}

/** The update of BAY1_P1, report then apply at the suggested decisions: what the report lists of the entries and warns. */
export async function updateAndReadEntries(
	params: SclTest.ActParams<DataSetEntriesCase>,
): Promise<{ entries: string[]; warnings: string[] }> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml: testCase.sourceXml,
		baseXml: testCase.baseXml,
		targetInstance: BAY1_P1,
	})
	const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			report,
			resolution: {
				decisions: testCase.skipEveryGroup ? skipped(report) : atSuggestedAction(report),
			},
		})
	})
	return {
		entries: entriesOf(report.instances.map((instance) => instance.tree)).sort(),
		warnings: (report.warnings ?? []).flatMap((warning) =>
			warning.code === 'data-set-entries-removed' ? [`${warning.code} ${warning.reason}`] : [],
		),
	}
}

// Every decision group of the report skipped.
function skipped(report: DiffReport): DecisionMap {
	return new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, 'skip'] as const),
	)
}
