import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'
import { BAY1_P1, GCB1_UUID } from './ied.system-settings.test.constants'

import type { SettingsCase } from './ied.system-settings.test-cases.types'
import type { Scl } from '@/v2019C1/config'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// What the report keeps of the project's, read from its nodes.
export function keptOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.keptAttributeChanges ?? []).map(
			(kept) => `${node.instanceRef?.tagName ?? node.tagName} ${kept.name} ${kept.reason}`,
		),
		...(node.keptTextChange ? [`${node.tagName} text ${node.keptTextChange.reason}`] : []),
		...keptOf(node.children),
	])
}

// What the report lists as written text, `<tag> <before>→<after>`.
function textChangesOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.textChange
			? [`${node.tagName} ${node.textChange.before}→${node.textChange.after}`]
			: []),
		...textChangesOf(node.children),
	])
}

// What the report lists taken over.
function takenOverOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.takenOver ? [node.tagName] : []),
		...takenOverOf(node.children),
	])
}

/** The update of BAY1_P1, report then apply, the take-over named or not: what the report keeps and takes over. */
export async function updateAndRead(
	params: SclTest.ActParams<SettingsCase> & {
		takesOver?: 'gcb1' | 'limit'
		keeps?: 'gcb1' | 'limit'
	},
): Promise<{ kept: string[]; takenOver: string[]; textChanges: string[] }> {
	const { project, target, testCase, takesOver, keeps } = params
	if (!target) throw new Error('target required')
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml: testCase.sourceXml,
		baseXml: testCase.baseXml,
		targetInstance: BAY1_P1,
	})
	const [named] =
		takesOver === 'gcb1'
			? await target.query.findByAttributes({
					tagName: 'GSEControl',
					attributes: { uuid: GCB1_UUID },
				})
			: takesOver === 'limit'
				? await target.query.findByAttributes({ tagName: 'DAI', attributes: { name: 'limit' } })
				: []
	const [kept] =
		keeps === 'gcb1'
			? await target.query.findByAttributes({
					tagName: 'GSEControl',
					attributes: { uuid: GCB1_UUID },
				})
			: keeps === 'limit'
				? await target.query.findByAttributes({ tagName: 'DAI', attributes: { name: 'limit' } })
				: []
	const keep = kept
		? [{ element: { tagName: kept.tagName, id: kept.id } } as { element: Scl.Ref<Scl.ElementsOf> }]
		: undefined
	const takeOver = named
		? [
				{ element: { tagName: named.tagName, id: named.id } } as {
					element: Scl.Ref<Scl.ElementsOf>
				},
			]
		: undefined
	const report = await reportOrFail(
		target.query.lifecycle.report({ ...lifecycle, resolution: { takeOver, keep } }),
	)
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			report,
			resolution: { decisions: atSuggestedAction(report), takeOver, keep },
		})
	})
	const trees = report.instances.map((instance) => instance.tree)
	return {
		kept: keptOf(trees).sort(),
		takenOver: takenOverOf(trees).sort(),
		textChanges: textChangesOf(trees).sort(),
	}
}
