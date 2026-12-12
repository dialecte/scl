import { HOLDER_TAGS } from './base-pairing.constants'
import { indexByMatchKey, collectUuids } from './match-key'
import { pairByKeyOnLineageMiss } from './pair-by-key'
import { readTargetIndex } from './pair-by-target'
import { pairRenames } from './pair-renames'
import { walkedChildrenOf } from './private-wrapper-walk'
import {
	effectiveOf,
	groupOf,
	isGroupValue,
	isHolderLeftToDefault,
	isImported,
	isOnlyValues,
	isSettable,
	ixOf,
	nameOf,
	plainValueOf,
	slotOf,
} from './value-holder-rules'
import { slotsOf, slotsUnder } from './value-slots'

import { throwDialecteError } from '@dialecte/core'

import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { visibleAttributes } from '@/v2019C1/extensions/lifecycle/engine/visible-attributes'
import { IED_TOOL_FILE_TYPES } from '@/v2019C1/extensions/lifecycle/layers/ied/change-ownership.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import { rewriteObjectReference } from '@/v2019C1/hooks/shared'
import { SOURCE_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/shared/input-source.constants'

import type {
	BaseSlotsOfParams,
	BasePairing,
	ComposeKeyPairingsParams,
	ComposeRedirectsParams,
	ContentOfParams,
	DiffersInContentParams,
	FindBaseIedParams,
	HolderDefault,
	GroupFallback,
	PairedTrees,
	PairWithBaseParams,
	ReadBasePairingParams,
	SubtreeChangedParams,
	KeptAtDefaultParams,
	PairedAdditionParams,
	WithBasePairingParams,
} from './base-pairing.types'
import type { SlotSet, ValueSlot } from './value-slots.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

type Reader = Core.Query<Config> | Core.Transaction<Config>

/**
 * The removal base of an IED update with its pairing read, once the IED the update starts from is known: a template base
 * gets its pairing, any other removal base is returned as it is.
 */
export async function withBasePairing(
	reader: Reader,
	params: WithBasePairingParams,
): Promise<RemovalBase> {
	const { removalBase } = params
	if (removalBase.kind !== 'template-base') return removalBase
	const pairing = await readBasePairing(reader, {
		baseQuery: removalBase.query,
		sourceQuery: params.sourceQuery,
		sourceIedRef: params.sourceIedRef,
		instanceRef: params.instanceRef,
		fileType: params.fileType,
	})
	return { ...removalBase, pairing }
}

/**
 * Pair the project's IED, the version of the device file it was placed from and the newer version, once for one report
 * or apply: the three trees are read here and held, never per element. The base IED is the one the project's lineage names,
 * else the one named like the newer version's, else the only one of the base's file.
 */
export async function readBasePairing(
	reader: Reader,
	params: ReadBasePairingParams,
): Promise<BasePairing> {
	const { baseQuery, sourceQuery, sourceIedRef, instanceRef } = params
	const projectTree = await reader.any.getTree(instanceRef)
	const theirsTree = await sourceQuery.any.getTree(sourceIedRef)
	const baseRef = await findBaseIed({
		baseQuery,
		lineage: projectTree ? readAttribute({ record: projectTree, name: 'templateUuid' }) : '',
		name: theirsTree ? readAttribute({ record: theirsTree, name: 'name' }) : '',
	})
	const baseTree = baseRef ? await baseQuery.any.getTree(baseRef) : undefined
	if (!projectTree || !theirsTree || !baseTree) {
		return throwDialecteError('ASSERTION_FAILED', {
			detail: 'readBasePairing: an IED tree of the update was not found',
		})
	}
	const projectIndex = new Map<string, AnyTreeRecord>()
	await indexByMatchKey(reader, {
		node: projectTree,
		index: projectIndex,
		matchKey: 'templateUuid',
	})
	const baseIndex = new Map<string, AnyTreeRecord>()
	await indexByMatchKey(baseQuery, { node: baseTree, index: baseIndex, matchKey: 'uuid' })
	const baseUuids = new Set<string>()
	await collectUuids(baseQuery, { node: baseTree, out: baseUuids })
	const theirsUuids = new Set<string>()
	await collectUuids(sourceQuery, { node: theirsTree, out: theirsUuids })
	const valueTypes = {
		project: await readValueTypes(reader),
		base: await readValueTypes(baseQuery),
		theirs: await readValueTypes(sourceQuery),
	}
	const paired = pairWithBase({
		projectTree,
		baseTree,
		theirsTree,
		projectIndex,
		baseIndex,
		baseUuids,
		theirsUuids,
		valueTypes,
		slots: {
			project: slotsUnder({ node: projectTree, context: undefined, types: valueTypes.project }),
			base: slotsUnder({ node: baseTree, context: undefined, types: valueTypes.base }),
			theirs: slotsUnder({ node: theirsTree, context: undefined, types: valueTypes.theirs }),
		},
	})
	return { ...paired, valueTypes, fromDeviceTool: IED_TOOL_FILE_TYPES.has(params.fileType) }
}

/** The IED of the base the project's IED was placed from: by lineage, else by the newer version's name, else the file's only IED. */
async function findBaseIed(
	params: FindBaseIedParams,
): Promise<{ tagName: 'IED'; id: string } | undefined> {
	const ieds = await params.baseQuery.getRecordsByTagName('IED')
	const found =
		ieds.find(
			(ied) => params.lineage && readAttribute({ record: ied, name: 'uuid' }) === params.lineage,
		) ??
		ieds.find(
			(ied) => params.name && readAttribute({ record: ied, name: 'name' }) === params.name,
		) ??
		(ieds.length === 1 ? ieds[0] : undefined)
	return found && { tagName: 'IED', id: found.id }
}

/**
 * The pure pairing of three IED trees as held. The project is paired with the base by `templateUuid`, else by key
 * (an element the project re-created pairs too: the base's elements are the device's); the base with the newer version by
 * uuid, else by key. Composed top-down from the roots, this tells each newer element where it lands in the project, and
 * which elements one side dropped that the other changed.
 */
export function pairWithBase(params: PairWithBaseParams): PairedTrees {
	const { projectTree, baseTree, theirsTree } = params
	const targetIndexes = {
		project: readTargetIndex({ tree: projectTree }),
		base: readTargetIndex({ tree: baseTree }),
		theirs: readTargetIndex({ tree: theirsTree }),
	}
	const projectLeg = pairByKeyOnLineageMiss({
		sourceTree: baseTree,
		instanceTree: projectTree,
		index: params.projectIndex,
		sourceUuids: params.baseUuids,
		matchKey: 'templateUuid',
		systemElementsPair: true,
		targetIndexes: { source: targetIndexes.base, instance: targetIndexes.project },
	})
	const theirsLeg = pairByKeyOnLineageMiss({
		sourceTree: theirsTree,
		instanceTree: baseTree,
		index: params.baseIndex,
		sourceUuids: params.theirsUuids,
		matchKey: 'uuid',
		systemElementsPair: true,
		targetIndexes: { source: targetIndexes.theirs, instance: targetIndexes.base },
	})
	const baseToProject = new Map([[baseTree.id, projectTree.id], ...projectLeg.matches])
	const theirsToBase = new Map([[theirsTree.id, baseTree.id], ...theirsLeg.matches])
	const projectToBase = invert(baseToProject)
	const baseToTheirs = invert(theirsToBase)
	const baseById = nodesById(baseTree)
	const theirsById = nodesById(theirsTree)
	const projectById = nodesById(projectTree)

	const { slots, valueTypes } = params
	const renames = pairRenames({ projectTree, baseById, theirsById, projectToBase, theirsToBase })
	const pinned = new Map<string, string | undefined>()
	const staysDeleted = new Set<string>()
	// the entries the project deleted that stay deleted, by the data set they are in: those of a data set the device fixes are
	// the device's, added again (`staysDeletedIn`)
	const staysDeletedEntries = new Map<string, string>()
	const deletedButChanged = new Set<string>()
	const baseEffective = new Map<string, string>()
	const groupFallbacks = new Map<string, GroupFallback>()
	const consumedGroupLess = new Set<string>()
	const mappableValues = new Set<string>()
	// what the base's types give an instance only the newer version and the project added: by the instance's record id
	const addedTogether = new Map<string, SlotSet | ValueSlot | undefined>()
	const claimed = new Set<string>()
	const theirsParents = new Map<string, string>()
	const pendingTheirs = [theirsTree]
	for (let node = pendingTheirs.pop(); node; node = pendingTheirs.pop()) {
		const projectParent = projectById.get(
			node.id === theirsTree.id ? projectTree.id : (pinned.get(node.id) ?? ''),
		)
		const baseParentId = theirsToBase.get(node.id) ?? ''
		for (const child of node.tree) {
			theirsParents.set(child.id, node.id)
			if (child.tagName === VALUE_TAGS.attribute) {
				const slot = slotOf({ holder: child, slots: slots.theirs, parentId: node.id })
				if (slot?.objectReference && isImported({ holder: child, slot }))
					for (const value of child.tree) mappableValues.add(value.id)
			}
			const baseId = theirsToBase.get(child.id)
			const projectId = baseId ? baseToProject.get(baseId) : undefined
			const baseNode = baseId ? baseById.get(baseId) : undefined
			if (projectId) {
				pinned.set(child.id, projectId)
				pendingTheirs.push(child)
				continue
			}
			// new, or an element the project deleted: whatever the project holds, it is not this one
			pinned.set(child.id, undefined)
			if (!baseNode) {
				const sibling = pairedAddition({
					child,
					claimed,
					projectParent,
					projectToBase,
					theirsSlot: slotOf({ holder: child, slots: slots.theirs, parentId: node.id }),
					projectSlot: projectParent
						? slotOf({ holder: child, slots: slots.project, parentId: projectParent.id })
						: undefined,
					addedTogether: addedTogether.has(node.id),
				})
				if (!sibling) continue
				pinned.set(child.id, sibling.id)
				claimed.add(sibling.id)
				if (child.tagName === VALUE_TAGS.value) {
					const base = effectiveOf({
						slot: addedTogether.get(node.id) as ValueSlot | undefined,
						group: groupOf(child),
					})
					if (base !== undefined) baseEffective.set(child.id, base)
					continue
				}
				const baseSlots = baseSlotsOf({
					child,
					node,
					baseParentId,
					slots,
					valueTypes,
					addedTogether,
				})
				addedTogether.set(
					child.id,
					child.tagName === VALUE_TAGS.attribute ? baseSlots?.byName.get(nameOf(child)) : baseSlots,
				)
				pendingTheirs.push(child)
				continue
			}
			if (child.tagName === VALUE_TAGS.value && projectParent && groupOf(child) === '') {
				// the base and the newer version give every setting group one value; the project holds one per group
				const groups = projectParent.tree.filter(
					(group) => isGroupValue(group) && !projectToBase.has(group.id),
				)
				const slot = slotOf({
					holder: node,
					slots: slots.theirs,
					parentId: theirsParents.get(node.id) ?? '',
				})
				if (groups.length > 0 && isSettable({ holder: node, slot })) {
					for (const group of groups)
						groupFallbacks.set(group.id, {
							base: baseNode.value.trim(),
							theirs: child.value.trim(),
						})
					consumedGroupLess.add(child.id)
					continue
				}
			}
			const changed = subtreeChanged({ from: baseNode, to: child, pairs: baseToTheirs })
			// the project left the value to its default: the newer version's change is not one of its own to decide on
			const leftToDefault =
				HOLDER_TAGS.has(child.tagName) &&
				(child.tagName !== VALUE_TAGS.attribute ||
					isSettable({
						holder: baseNode,
						slot: slotOf({ holder: child, slots: slots.theirs, parentId: node.id }),
					})) &&
				isHolderLeftToDefault({ holder: baseNode, slots: slots.base, parentId: baseParentId })
			if (changed) {
				if (!leftToDefault) deletedButChanged.add(child.id)
			} else if (child.tagName === 'FCDA') staysDeletedEntries.set(child.id, node.id)
			else staysDeleted.add(child.id)
		}
	}

	const removedByTheirs = new Set<string>()
	const removedButChanged = new Set<string>()
	const holderDefaults = new Map<string, HolderDefault>()
	const pendingProject = [projectTree]
	function baseToProjectText(text: string): string | undefined {
		return rewriteObjectReference({ value: text, renames: renames.base, iedId: renames.iedId })
	}
	for (let node = pendingProject.pop(); node; node = pendingProject.pop()) {
		for (const child of node.tree) {
			const baseId = projectToBase.get(child.id)
			const baseNode = baseId ? baseById.get(baseId) : undefined
			// no base element: the project's own, nothing tells it was dropped
			if (!baseId || !baseNode) continue
			if (baseToTheirs.has(baseId)) {
				pendingProject.push(child)
				continue
			}
			const kept = keptAtDefault({
				child,
				baseNode,
				baseParentId: projectToBase.get(node.id) ?? '',
				baseToTheirs,
				slots,
			})
			if (kept) {
				holderDefaults.set(child.id, kept)
				continue
			}
			removedByTheirs.add(child.id)
			if (
				subtreeChanged({
					from: baseNode,
					to: child,
					pairs: baseToProject,
					mapFrom: baseToProjectText,
				})
			)
				removedButChanged.add(child.id)
		}
	}

	return {
		projectToBase,
		baseById,
		theirsRoot: theirsTree,
		projectById,
		theirsById,
		theirsToBase,
		pinned,
		keyPairings: composeKeyPairings({
			pinned,
			theirsById,
			projectById,
			theirsToBase,
			baseToTheirs,
			projectLeg,
			theirsLeg,
		}),
		redirects: composeRedirects({ pinned, theirsById, projectById }),
		removedByTheirs,
		removedButChanged,
		staysDeleted,
		staysDeletedEntries,
		deletedButChanged,
		holderDefaults,
		baseEffective,
		groupFallbacks,
		consumedGroupLess,
		renames,
		mappableValues,
	}
}

/** What an element of the newer version stands for in the project, by its uuid: for the references the update adds. */
function composeRedirects(params: ComposeRedirectsParams): RedirectMapping[] {
	const { pinned, theirsById, projectById } = params
	return [...pinned].flatMap(([theirsId, projectId]): RedirectMapping[] => {
		const theirs = theirsById.get(theirsId)
		const project = projectId ? projectById.get(projectId) : undefined
		const sourceUuid = theirs
			? readAttribute({ record: theirs, name: 'uuid', defaults: 'none' })
			: ''
		if (!project || !sourceUuid) return []
		return [
			{
				sourceUuid,
				target: { tagName: project.tagName, id: project.id } as Scl.Ref<Scl.ElementsOf>,
			},
		]
	})
}

/** The two legs' pairs composed as one key pass's result: the redirects, the keys and the twins of the walk's pairs. */
function composeKeyPairings(params: ComposeKeyPairingsParams): BasePairing['keyPairings'] {
	const { pinned, theirsById, projectById, theirsToBase, projectLeg, theirsLeg } = params
	const pinnedMatches = new Map<string, string>()
	const redirectedSourceUuids = new Map<string, string>()
	const keys = new Map<string, string>()
	const twins = new Set<string>()
	for (const [theirsId, projectId] of pinned) {
		if (!projectId) continue
		pinnedMatches.set(theirsId, projectId)
		const theirs = theirsById.get(theirsId)
		const project = projectById.get(projectId)
		const theirsUuid = theirs
			? readAttribute({ record: theirs, name: 'uuid', defaults: 'none' })
			: ''
		const projectUuid = project
			? readAttribute({ record: project, name: 'uuid', defaults: 'none' })
			: ''
		if (theirsUuid && projectUuid) redirectedSourceUuids.set(projectUuid, theirsUuid)
		const baseId = theirsToBase.get(theirsId)
		const key = theirsLeg.keys.get(theirsId) ?? (baseId ? projectLeg.keys.get(baseId) : undefined)
		if (key !== undefined) keys.set(theirsId, key)
		if (theirsLeg.twins.has(theirsId) || (baseId && projectLeg.twins.has(baseId)))
			twins.add(theirsId)
	}
	return {
		pinnedMatches,
		redirectedSourceUuids,
		keys,
		twins,
		matches: pinnedMatches,
	}
}

/**
 * Whether an element held on both sides, with what it holds, was changed from the base's: an attribute that is no identity
 * (the uuids, the lineage and the references' uuids), the text, an element one side holds the other does not. An input
 * the system tool made (an `ExtRef` with no internal address) goes with the element, and what binds a device input to its
 * source is the system's: neither counts. Types and values are compared as written (a text also as the project's names write
 * it, `mapFrom`): the semantic comparison is the three-way's.
 */
export function subtreeChanged(params: SubtreeChangedParams): boolean {
	const { from, to, pairs, mapFrom } = params
	if (differsInContent({ from, to, mapFrom })) return true
	const fromChildren = walkedChildrenOf({ node: from }).filter(isCompared)
	const toChildren = walkedChildrenOf({ node: to }).filter(isCompared)
	const reached = new Set<string>()
	for (const child of fromChildren) {
		const counterpartId = pairs.get(child.id)
		const counterpart = toChildren.find((candidate) => candidate.id === counterpartId)
		if (!counterpart) return true
		reached.add(counterpart.id)
		if (subtreeChanged({ from: child, to: counterpart, pairs, mapFrom })) return true
	}
	return toChildren.some((child) => !reached.has(child.id))
}

/** An element of the content: the inputs the system tool made are not. */
function isCompared(node: AnyTreeRecord): boolean {
	if (node.tagName === 'ExtRef')
		return Boolean(readAttribute({ record: node, name: 'intAddr', defaults: 'none' }))
	// an Inputs left holding only the system tool's inputs goes with them
	if (node.tagName === 'Inputs') return node.tree.some(isCompared)
	return true
}

/** Whether the visible attributes or the text of two paired elements differ. */
function differsInContent(params: DiffersInContentParams): boolean {
	const { from, to, mapFrom } = params
	const text = from.value.trim()
	// a text the project's names write another way is the base's text still
	if (text !== to.value.trim() && mapFrom?.(text) !== to.value.trim()) return true
	const fromAttributes = contentOf({ node: from, counterpart: to })
	const toAttributes = contentOf({ node: to, counterpart: from })
	const names = new Set([...Object.keys(fromAttributes), ...Object.keys(toAttributes)])
	return [...names].some((name) => fromAttributes[name] !== toAttributes[name])
}

/** The attributes of an element that are its content, as written. */
function contentOf(params: ContentOfParams): Record<string, string> {
	const { node, counterpart } = params
	const attributes = readAttributes({ record: node, defaults: 'none' })
	const visible = visibleAttributes({
		record: node,
		attributes,
		counterpartAttributes: readAttributes({ record: counterpart, defaults: 'none' }),
		namesFollow: 'source',
	})
	const bound = SOURCE_ATTRIBUTES_BY_TAG.get(node.tagName) ?? []
	return Object.fromEntries(Object.entries(visible).filter(([name]) => !bound.includes(name)))
}

/** Every element of a tree by record id. */
function nodesById(tree: AnyTreeRecord): ReadonlyMap<string, AnyTreeRecord> {
	const nodes = new Map<string, AnyTreeRecord>()
	const pending = [tree]
	for (let node = pending.pop(); node; node = pending.pop()) {
		nodes.set(node.id, node)
		pending.push(...node.tree)
	}
	return nodes
}

/** A map read the other way: value to key. */
function invert(map: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
	return new Map([...map].map(([key, value]) => [value, key]))
}

/**
 * What the project deleted and the newer version left as the base had it: stays deleted, but for what the device owns
 * (`deviceOwned`: a fixed control block or data set, a logical node, an entry of a data set the device fixes): put back.
 */
export function staysDeletedIn(params: {
	basePairing: Pick<BasePairing, 'staysDeleted' | 'staysDeletedEntries' | 'consumedGroupLess'>
	/** What the device owns of them: put back, never left deleted (`NotPermittedEdits.deletions`). */
	deviceOwned: ReadonlySet<string>
	/** The data sets a fixed structure (the ownership policy's): their entries are put back whatever the file's kind. */
	fixedDataSets: ReadonlySet<string>
}): ReadonlySet<string> {
	const { basePairing, deviceOwned, fixedDataSets } = params
	const entries = [...basePairing.staysDeletedEntries]
		.filter(([, dataSetId]) => !fixedDataSets.has(dataSetId))
		.map(([id]) => id)
	return new Set([
		...[...basePairing.staysDeleted, ...entries].filter((id) => !deviceOwned.has(id)),
		...basePairing.consumedGroupLess,
	])
}

/**
 * The project's element an addition of the newer version is the same as, when both added one: a data object, a
 * sub-instance or a settable data attribute instance of the same name (and index), or, below one, a `Val` of the same
 * setting group. None when the project has none the base knew or another addition already took.
 */
function pairedAddition(params: PairedAdditionParams): AnyTreeRecord | undefined {
	const { child, projectParent, projectToBase, claimed } = params
	if (!projectParent) return undefined
	function free(candidate: AnyTreeRecord): boolean {
		return !projectToBase.has(candidate.id) && !claimed.has(candidate.id)
	}
	if (child.tagName === VALUE_TAGS.value)
		return params.addedTogether
			? projectParent.tree.find(
					(candidate) =>
						candidate.tagName === VALUE_TAGS.value &&
						free(candidate) &&
						groupOf(candidate) === groupOf(child),
				)
			: undefined
	if (!HOLDER_TAGS.has(child.tagName)) return undefined
	return projectParent.tree.find(
		(candidate) =>
			candidate.tagName === child.tagName &&
			free(candidate) &&
			nameOf(candidate) === nameOf(child) &&
			ixOf(candidate) === ixOf(child) &&
			(child.tagName !== VALUE_TAGS.attribute ||
				params.addedTogether ||
				(isSettable({ holder: child, slot: params.theirsSlot }) &&
					isSettable({ holder: candidate, slot: params.projectSlot }))),
	)
}

/** What the base's types give the children of an instance both sides added: the slots of its type. */
function baseSlotsOf(params: BaseSlotsOfParams): SlotSet | undefined {
	const { child, node, baseParentId, slots, valueTypes, addedTogether } = params
	if (child.tagName === VALUE_TAGS.attribute) {
		const parent = addedTogether.get(node.id)
		return parent && 'byName' in parent ? parent : slots.base.get(baseParentId)
	}
	const typeId = slots.theirs.get(child.id)?.typeId
	return typeId ? slotsOf({ typeId, types: valueTypes.base }) : undefined
}

/**
 * A project data attribute instance the newer version dropped that the base held at the value its type gives: the
 * project keeps it. The newer version's type default stands for it, equal to what the base held.
 */
function keptAtDefault(params: KeptAtDefaultParams): HolderDefault | undefined {
	const { child, baseNode, baseParentId, baseToTheirs, slots } = params
	if (child.tagName !== VALUE_TAGS.attribute || !isOnlyValues(baseNode)) return undefined
	const baseSlot = slotOf({ holder: baseNode, slots: slots.base, parentId: baseParentId })
	const theirsSlot = slotOf({
		holder: baseNode,
		slots: slots.theirs,
		parentId: baseToTheirs.get(baseParentId) ?? '',
	})
	if (
		!isSettable({ holder: baseNode, slot: baseSlot }) ||
		!isSettable({ holder: baseNode, slot: theirsSlot })
	)
		return undefined
	const base = plainValueOf(baseNode)
	const before = plainValueOf(child)
	const after = effectiveOf({ slot: theirsSlot, group: '' })
	return base !== undefined && before !== undefined && after === base
		? { before, after, base }
		: undefined
}
