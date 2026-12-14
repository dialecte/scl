import { decideRequired, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'
import { BAY1_P1 } from './ied.system-settings.test.constants'

import type { SupervisionLimitsCase } from './ied.supervision-limits.test-cases.types'
import type { DiffNode, ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// The logical nodes the report adds, removes or keeps (`LN` nodes the file's or the project's), `<change> <reason or ->`.
function listedLogicalNodes(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.tagName === 'LN' && node.change !== 'unchanged' && node.change !== 'modified'
			? [`${node.change} ${node.reason ?? '-'}`]
			: []),
		...listedLogicalNodes(node.children),
	])
}

function supervisionWarningsOf(warnings: readonly ReportWarning[]): string[] {
	return warnings.flatMap((warning) => {
		if (warning.code === 'supervision-over-max')
			return [`${warning.code} ${warning.lnClass} ${warning.maximum} ${warning.written}`]
		if (warning.code === 'supervision-last-removed') return [`${warning.code} ${warning.lnClass}`]
		return []
	})
}

/**
 * The update of BAY1_P1, report then apply at the suggested decisions, a reference to data the update deletes accepted
 * (it goes with that data): the logical nodes and supervision warnings it reports.
 */
export async function updateAndReadLimits(
	params: SclTest.ActParams<SupervisionLimitsCase>,
): Promise<{ supervision: string[]; warnings: string[] }> {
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
			resolution: {
				...resolution,
				decisions: decideRequired({ report, reason: 'names-deleted-data', decision: 'accept' }),
			},
		})
	})
	return {
		supervision: listedLogicalNodes(report.instances.map((instance) => instance.tree)).sort(),
		warnings: supervisionWarningsOf(report.warnings ?? []).sort(),
	}
}
