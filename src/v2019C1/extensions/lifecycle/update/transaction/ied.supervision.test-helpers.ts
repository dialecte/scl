import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'
import { BAY1_P1 } from './ied.system-settings.test.constants'

import type { SupervisionCase } from './ied.supervision.test-cases.types'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// What the report lists of the supervision logical nodes (`LN` nodes the project's or the file's), `<change> <reason or ->`.
function supervisionOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.tagName === 'LN' && node.change !== 'unchanged' && node.change !== 'modified'
			? [`${node.change} ${node.reason ?? '-'}`]
			: []),
		...(node.keptTextChange ? [`${node.tagName} ${node.keptTextChange.reason}`] : []),
		...supervisionOf(node.children),
	])
}

/** The update of BAY1_P1, report then apply at the suggested decisions: what the report lists of the supervision. */
export async function updateAndReadSupervision(
	params: SclTest.ActParams<SupervisionCase>,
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
	const resolution = testCase.supervision ? { supervision: testCase.supervision } : {}
	const report = await reportOrFail(target.query.lifecycle.report({ ...lifecycle, resolution }))
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			report,
			resolution: { ...resolution, decisions: atSuggestedAction(report) },
		})
	})
	return supervisionOf(report.instances.map((instance) => instance.tree)).sort()
}
