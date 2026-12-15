import { readAttribute } from '@/v2019C1/helpers'
import { OBJECT_REFERENCE_NAMING_ATTRIBUTES } from '@/v2019C1/hooks/before-commit/object-reference-values.constants'
import { addressOf, renamesBetween } from '@/v2019C1/hooks/shared/object-reference-address'

import type { PairRenamesParams, PairedRenames } from './pair-renames.types'
import type { ObjectReferenceRename } from '@/v2019C1/hooks/shared/object-reference-rewrite.types'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * The names the project gave the elements of its IED that the version it was placed from and the newer version name
 * otherwise: each as the renames that move an object reference value from those names to the project's (`base`: from the
 * placed version's, `theirs`: from the newer one's). An element is renamed when a naming attribute of its own differs, a
 * logical device too when its IED's name does (its names start with it). Walked once from the trees, nothing is read.
 */
export function pairRenames(params: PairRenamesParams): PairedRenames {
	const { projectTree, baseById, theirsById, projectToBase, theirsToBase } = params
	const baseToTheirs = new Map([...theirsToBase].map(([theirs, base]) => [base, theirs]))
	const projectAncestries = ancestriesOf(projectTree)
	const baseAncestries = ancestriesOf(baseById.get(projectToBase.get(projectTree.id) ?? ''))
	const theirsAncestries = ancestriesOf(
		theirsById.get(baseToTheirs.get(projectToBase.get(projectTree.id) ?? '') ?? ''),
	)
	const base: ObjectReferenceRename[] = []
	const theirs: ObjectReferenceRename[] = []
	for (const [projectId, ancestry] of projectAncestries) {
		const project = ancestry.at(-1)
		const baseId = projectToBase.get(projectId)
		const theirsId = baseId ? baseToTheirs.get(baseId) : undefined
		if (!project || !baseId || !OBJECT_REFERENCE_NAMING_ATTRIBUTES.has(project.tagName)) continue
		const after = addressOf({ record: project, ancestry: ancestry.slice(0, -1) })
		for (const [id, ancestries, out] of [
			[baseId, baseAncestries, base],
			[theirsId, theirsAncestries, theirs],
		] as const) {
			const before = id ? ancestries.get(id) : undefined
			const former = before?.at(-1)
			if (!before || !former || !after) continue
			if (!isRenamed({ former, project, formerIed: before[0], projectIed: ancestry[0] })) continue
			const address = addressOf({ record: former, ancestry: before.slice(0, -1) })
			if (!address) continue
			out.push(...renamesBetween({ before: address, after, iedId: projectTree.id, shared: false }))
		}
	}
	return { iedId: projectTree.id, base, theirs }
}

/** Whether a naming attribute of the element differs, or, for a logical device, the name of its IED. */
function isRenamed(params: {
	former: AnyRawRecord
	project: AnyRawRecord
	formerIed: AnyRawRecord | undefined
	projectIed: AnyRawRecord | undefined
}): boolean {
	const { former, project } = params
	const names = OBJECT_REFERENCE_NAMING_ATTRIBUTES.get(project.tagName) ?? []
	const own = names.some((name) => attributeOf(former, name) !== attributeOf(project, name))
	return (
		own ||
		(project.tagName === 'LDevice' &&
			attributeOf(params.formerIed, 'name') !== attributeOf(params.projectIed, 'name'))
	)
}

function attributeOf(record: AnyRawRecord | undefined, name: string): string {
	return record ? (readAttribute({ record, name, defaults: 'none' }) ?? '') : ''
}

/** Each element of a tree with the records above it, from the tree's root down (the element last). */
function ancestriesOf(root: AnyTreeRecord | undefined): Map<string, AnyTreeRecord[]> {
	const out = new Map<string, AnyTreeRecord[]>()
	if (!root) return out
	const pending: AnyTreeRecord[][] = [[root]]
	for (let path = pending.pop(); path; path = pending.pop()) {
		const node = path.at(-1)
		if (!node) continue
		out.set(node.id, path)
		for (const child of node.tree) pending.push([...path, child])
	}
	return out
}
