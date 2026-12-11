import { classifyAttribute, classifyElement, classifyText } from './change-ownership'
import { NO_NOT_PERMITTED_EDITS } from './not-permitted.constants'
import { projectOwnedAttributes } from './project-owned-attributes'
import { visibleAttributes } from './visible-attributes'

import { readAttributes } from '@/v2019C1/helpers'

import type { BasePairing } from './base-pairing.types'
import type {
	EditDecision,
	EditDecisions,
	EditedAttributes,
	NotPermittedEdit,
	NotPermittedEdits,
	ReadNotPermittedParams,
} from './not-permitted.types'
import type { Keeps, TakeOvers } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The project's edits of the device's parts the update finds in the pairing, once per update. A device file's update given
 * the version it was placed from tells which elements the project deleted that the device owns: those the newer version
 * left as the base had them (`staysDeleted`, data set entries) and those it changed (`deletedButChanged`). A vendor `Private`
 * is the private wrapper's walk, not the class's.
 */
export function readNotPermitted(params: ReadNotPermittedParams): NotPermittedEdits {
	const { basePairing, rule } = params
	if (!basePairing?.fromDeviceTool) return { ...NO_NOT_PERMITTED_EDITS, rule }
	const decisions = resolveEditDecisions(params)
	const deletions = readDeviceOwnedDeletions({ ...params, basePairing })
	return { rule, deletions, ...readValueEdits({ ...params, basePairing }), decisions }
}

/** The topmost elements the project deleted of the newer version's that only the device's tool may delete. */
export function readDeviceOwnedDeletions(params: {
	basePairing: BasePairing
	policy: ReadNotPermittedParams['policy']
	settableValues: ReadNotPermittedParams['settableValues']
}): ReadonlySet<string> {
	const { basePairing, policy, settableValues } = params
	if (!basePairing.fromDeviceTool) return new Set()
	const deleted: [string, string | undefined][] = [
		...[...basePairing.staysDeleted].map((id): [string, undefined] => [id, undefined]),
		...basePairing.staysDeletedEntries,
		...[...basePairing.deletedButChanged].map((id): [string, undefined] => [id, undefined]),
	]
	return new Set(
		deleted
			.filter(([id, parentId]) =>
				isDeviceOwned({ basePairing, id, parentId, policy, settableValues }),
			)
			.map(([id]) => id),
	)
}

/** Whether a part of the newer version, deleted by the project, is only the device's tool to delete. */
function isDeviceOwned(params: {
	basePairing: BasePairing
	id: string
	parentId: string | undefined
	policy: ReadNotPermittedParams['policy']
	settableValues: ReadNotPermittedParams['settableValues']
}): boolean {
	const { basePairing, id, parentId, policy, settableValues } = params
	const record = basePairing.theirsById.get(id)
	if (!record || record.tagName === 'Private') return false
	const parent = parentId ? basePairing.theirsById.get(parentId) : undefined
	return (
		classifyElement({
			tagName: record.tagName,
			section: 'ied',
			record,
			parent,
			policy,
			settableValues,
		}).ownership === 'device-owned'
	)
}

/** The edits of attributes and texts of the device's parts the project made, by the project element's record id. */
function readValueEdits(params: ReadNotPermittedParams & { basePairing: BasePairing }): {
	attributes: Map<string, Map<string, NotPermittedEdit>>
	values: Map<string, NotPermittedEdit>
} {
	const { basePairing, policy, settableValues, namesFollow } = params
	const attributes = new Map<string, Map<string, NotPermittedEdit>>()
	const values = new Map<string, NotPermittedEdit>()
	const baseToProject = new Map(
		[...basePairing.projectToBase].map(([project, base]) => [base, project]),
	)
	const rootProject = baseToProject.get(
		basePairing.theirsToBase.get(basePairing.theirsRoot.id) ?? '',
	)
	const pairs: [string, string][] = [
		...(rootProject ? [[basePairing.theirsRoot.id, rootProject] as [string, string]] : []),
		...[...basePairing.pinned].flatMap(([theirsId, projectId]): [string, string][] =>
			projectId ? [[theirsId, projectId]] : [],
		),
	]
	const parents = parentsOf(basePairing.theirsRoot)
	for (const [theirsId, projectId] of pairs) {
		const theirs = basePairing.theirsById.get(theirsId)
		const project = basePairing.projectById.get(projectId)
		const base = basePairing.baseById.get(basePairing.theirsToBase.get(theirsId) ?? '')
		if (!theirs || !project || !base) continue
		if (theirs.tagName === 'Val') {
			const edit = editedText({ theirs, project, base })
			if (
				edit &&
				classifyText({ valId: theirsId, policy, settableValues }).ownership === 'device-owned'
			)
				values.set(projectId, edit)
			continue
		}
		const owner = classifyElement({
			tagName: theirs.tagName,
			section: 'ied',
			record: theirs,
			parent: parents.get(theirsId),
			policy,
			settableValues,
		})
		if (owner.ownership !== 'device-owned') continue
		const owned = projectOwnedAttributes({
			tagName: project.tagName,
			instanceAttributes: readAttributes({ record: project, defaults: 'none' }),
			sourceAttributes: readAttributes({ record: theirs, defaults: 'none' }),
			sourceRecord: theirs,
			namesFollow,
			projectNamesLogicalDevices: params.projectNamesLogicalDevices,
		}).attributes
		const edited = editedAttributes({ theirs, project, base, namesFollow })
			.filter(([name]) => !owned.has(name))
			.filter(
				([name]) =>
					classifyAttribute({ tagName: theirs.tagName, recordId: theirsId, name, policy })
						.ownership === 'device-owned',
			)
		if (edited.length > 0) attributes.set(projectId, new Map(edited))
	}
	return { attributes, values }
}

/** The text of a `Val` the project changed from the base's, when the newer version's differs from the project's. */
function editedText(params: {
	theirs: AnyTreeRecord
	project: AnyTreeRecord
	base: AnyTreeRecord
}): NotPermittedEdit | undefined {
	const { theirs, project, base } = params
	const edited =
		project.value.trim() !== base.value.trim() && project.value.trim() !== theirs.value.trim()
	return edited ? { base: base.value.trim() } : undefined
}

/** The visible attributes the project changed from the base's, when the newer version's differs from the project's. */
function editedAttributes(params: {
	theirs: AnyTreeRecord
	project: AnyTreeRecord
	base: AnyTreeRecord
	namesFollow: ReadNotPermittedParams['namesFollow']
}): [string, NotPermittedEdit][] {
	const { theirs, project, base, namesFollow } = params
	const theirsAttributes = readAttributes({ record: theirs, defaults: 'none' })
	function visibleOf(record: AnyTreeRecord): Record<string, string> {
		return visibleAttributes({
			record,
			attributes: readAttributes({ record, defaults: 'none' }),
			counterpartAttributes: theirsAttributes,
			namesFollow,
		})
	}
	const projectVisible = visibleOf(project)
	const baseVisible = visibleOf(base)
	const theirsVisible = visibleAttributes({
		record: theirs,
		attributes: theirsAttributes,
		counterpartAttributes: readAttributes({ record: project, defaults: 'none' }),
		namesFollow,
	})
	return [...new Set([...Object.keys(projectVisible), ...Object.keys(baseVisible)])]
		.filter(
			(name) =>
				projectVisible[name] !== baseVisible[name] && projectVisible[name] !== theirsVisible[name],
		)
		.map((name): [string, NotPermittedEdit] => [
			name,
			baseVisible[name] === undefined ? {} : { base: baseVisible[name] },
		])
}

/** The parent of each element of a tree, by record id. */
function parentsOf(root: AnyTreeRecord): ReadonlyMap<string, AnyTreeRecord> {
	const parents = new Map<string, AnyTreeRecord>()
	const pending = [root]
	for (let node = pending.pop(); node; node = pending.pop()) {
		for (const child of node.tree) parents.set(child.id, node)
		pending.push(...node.tree)
	}
	return parents
}

/**
 * What the consumer decided of the project's edits, by project record id: an element a take-over names takes the device
 * file's for every item at or below it, one a keep names keeps the project's; the innermost naming wins; `'all'` decides
 * everything not named; named by both, the take-over wins.
 */
export function resolveEditDecisions(params: {
	instanceTree: AnyTreeRecord
	takeOver: TakeOvers | undefined
	keep: Keeps | undefined
}): EditDecisions {
	const { instanceTree, takeOver, keep } = params
	const fallback: EditDecision | undefined =
		takeOver === 'all' ? 'take' : keep === 'all' ? 'keep' : undefined
	function named(list: TakeOvers | Keeps | undefined): Set<string> {
		return new Set(
			list && list !== 'all'
				? list.map((entry) => `${entry.element.tagName}:${entry.element.id ?? ''}`)
				: [],
		)
	}
	const takes = named(takeOver)
	const keeps = named(keep)
	const ids = new Map<string, EditDecision>()
	function walk(node: AnyTreeRecord, inherited: EditDecision | undefined): void {
		const key = `${node.tagName}:${node.id}`
		const own = takes.has(key) ? 'take' : keeps.has(key) ? 'keep' : inherited
		if (own) ids.set(node.id, own)
		for (const child of node.tree) walk(child, own)
	}
	walk(instanceTree, undefined)
	return { ...(fallback ? { fallback } : {}), ids }
}

/** What the consumer decided of the edits of one project element, when it decided. */
export function editDecisionOf(params: {
	edits: NotPermittedEdits
	instanceId: string
}): EditDecision | undefined {
	return params.edits.decisions.ids.get(params.instanceId) ?? params.edits.decisions.fallback
}

/** The project's edits of the attributes of one element, and what the update does with each. */
export function editedAttributesOf(params: {
	edits: NotPermittedEdits
	instanceId: string
}): EditedAttributes {
	const { edits, instanceId } = params
	const own = edits.attributes.get(instanceId)
	if (!own) return { listed: new Map(), kept: new Map() }
	const decision = editDecisionOf({ edits, instanceId })
	if (edits.rule === 'apply' || decision === 'take') return { listed: own, kept: new Map() }
	return {
		listed: new Map(),
		kept: new Map(
			[...own].map(([name, edit]) => [name, { ...edit, undecided: decision === undefined }]),
		),
	}
}

/** The project elements whose not-permitted edit waits for `takeOver` or `keep` (`notPermitted: 'decide'`). */
export function undecidedEditIds(edits: NotPermittedEdits): string[] {
	if (edits.rule !== 'decide') return []
	return [...edits.attributes.keys(), ...edits.values.keys()].filter(
		(instanceId) => editDecisionOf({ edits, instanceId }) === undefined,
	)
}
