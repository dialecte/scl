import type { AttributeItem, TextItem } from './ied-not-permitted-test-steps.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** Every text change and kept text change of the report, in tree order. */
export function textItems(report: DiffReport): TextItem[] {
	return report.instances.flatMap((instance) => textItemsOf(instance.tree))
}

function textItemsOf(node: DiffNode): TextItem[] {
	const written = node.textChange
		? [
				{
					list: 'written' as const,
					before: node.textChange.before,
					after: node.textChange.after,
					...(node.textChange.base === undefined ? {} : { base: node.textChange.base }),
					...(node.textChange.notPermitted ? { notPermitted: true as const } : {}),
					...(node.takenOver ? { takenOver: true as const } : {}),
				},
			]
		: []
	const kept = node.keptTextChange
		? [
				{
					list: 'kept' as const,
					before: node.keptTextChange.before,
					after: node.keptTextChange.after,
					reason: node.keptTextChange.reason,
					...(node.keptTextChange.base === undefined ? {} : { base: node.keptTextChange.base }),
					...(node.keptTextChange.undecided ? { undecided: true as const } : {}),
				},
			]
		: []
	return [...written, ...kept, ...node.children.flatMap(textItemsOf)]
}

/** Every attribute change and kept attribute change of the report of the tags named, in tree order. */
export function attributeItems(report: DiffReport, tags: readonly string[]): AttributeItem[] {
	return report.instances.flatMap((instance) => attributeItemsOf(instance.tree, tags))
}

function attributeItemsOf(node: DiffNode, tags: readonly string[]): AttributeItem[] {
	const own = tags.includes(node.tagName)
		? [
				...(node.attributeChanges ?? []).map((change): AttributeItem => ({
					tagName: node.tagName,
					list: 'written',
					name: change.name,
					...(change.before === undefined ? {} : { before: change.before }),
					...(change.after === undefined ? {} : { after: change.after }),
					...(change.base === undefined ? {} : { base: change.base }),
					...(change.notPermitted ? { notPermitted: true as const } : {}),
				})),
				...(node.keptAttributeChanges ?? []).map((change): AttributeItem => ({
					tagName: node.tagName,
					list: 'kept',
					name: change.name,
					...(change.before === undefined ? {} : { before: change.before }),
					...(change.after === undefined ? {} : { after: change.after }),
					...(change.base === undefined ? {} : { base: change.base }),
					reason: change.reason,
					...(change.undecided ? { undecided: true as const } : {}),
				})),
			]
		: []
	return [...own, ...node.children.flatMap((child) => attributeItemsOf(child, tags))]
}

/** The tags of the nodes of the report that are put back as not permitted (`DiffNode.notPermitted`), in tree order. */
export function notPermittedNodes(report: DiffReport): string[] {
	return report.instances.flatMap((instance) => notPermittedTagsOf(instance.tree))
}

function notPermittedTagsOf(node: DiffNode): string[] {
	return [
		...(node.notPermitted ? [node.tagName] : []),
		...node.children.flatMap(notPermittedTagsOf),
	]
}
