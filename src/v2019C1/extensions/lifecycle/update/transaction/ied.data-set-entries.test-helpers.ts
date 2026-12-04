import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'
import { BAY1_P1 } from './ied.system-settings.test.constants'

import type { DataSetEntriesCase } from './ied.data-set-entries.test-cases.types'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// What the report lists of the data set entries, `<change> <reason or ->`.
function entriesOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.tagName === 'FCDA' && node.change !== 'unchanged'
			? [`${node.change} ${node.reason ?? '-'}`]
			: []),
		...entriesOf(node.children),
	])
}

/** The update of BAY1_P1, report then apply at the suggested decisions: what the report lists of the entries. */
export async function updateAndReadEntries(
	params: SclTest.ActParams<DataSetEntriesCase>,
): Promise<string[]> {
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
			resolution: { decisions: atSuggestedAction(report) },
		})
	})
	return entriesOf(report.instances.map((instance) => instance.tree)).sort()
}
