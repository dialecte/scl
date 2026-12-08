import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'
import { keptOf } from './ied.system-settings.test-helpers'
import { BAY1_P1 } from './ied.system-settings.test.constants'

import type { RevisionOverflowCase } from './ied.revision-overflow.test-cases.types'
import type { DiffNode, ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// What the report lists as written text, `<tag> <before>→<after>`.
function textChangesOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.textChange
			? [`${node.tagName} ${node.textChange.before}→${node.textChange.after}`]
			: []),
		...textChangesOf(node.children),
	])
}

function revisionWarningsOf(warnings: readonly ReportWarning[]): string[] {
	return warnings.flatMap((warning) =>
		warning.code === 'revision-not-raised'
			? [`${warning.code} ${warning.attribute} ${warning.value} ${warning.refusal}`]
			: [],
	)
}

/** The update of BAY1_P1, report then apply at the suggested decisions: what it keeps, writes and warns of. */
export async function updateAndReadRevisions(
	params: SclTest.ActParams<RevisionOverflowCase>,
): Promise<{ kept: string[]; textChanges: string[]; warnings: string[] }> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml: testCase.sourceXml,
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
	const trees = report.instances.map((instance) => instance.tree)
	return {
		kept: keptOf(trees).sort(),
		textChanges: textChangesOf(trees).sort(),
		warnings: revisionWarningsOf(report.warnings ?? []).sort(),
	}
}
