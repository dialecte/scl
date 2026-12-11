import { indexByMatchKey, collectUuids } from './match-key'
import { pairByKeyOnLineageMiss } from './pair-by-key'
import { readTargetIndex } from './pair-by-target'
import { walkedChildrenOf } from './private-wrapper-walk'

import { throwDialecteError } from '@dialecte/core'

import { visibleAttributes } from '@/v2019C1/extensions/lifecycle/engine/visible-attributes'
import { IED_TOOL_FILE_TYPES } from '@/v2019C1/extensions/lifecycle/layers/ied/change-ownership.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import { SOURCE_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/shared/input-source.constants'

import type {
	BasePairing,
	ComposeKeyPairingsParams,
	ComposeRedirectsParams,
	ContentOfParams,
	DiffersInContentParams,
	FindBaseIedParams,
	PairWithBaseParams,
	ReadBasePairingParams,
	SubtreeChangedParams,
	WithBasePairingParams,
} from './base-pairing.types'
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
	const paired = pairWithBase({
		projectTree,
		baseTree,
		theirsTree,
		projectIndex,
		baseIndex,
		baseUuids,
		theirsUuids,
	})
	return { ...paired, fromDeviceTool: IED_TOOL_FILE_TYPES.has(params.fileType) }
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
export function pairWithBase(params: PairWithBaseParams): BasePairing {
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

	const pinned = new Map<string, string | undefined>()
	const staysDeleted = new Set<string>()
	// the entries the project deleted that stay deleted, by the data set they are in: those of a data set the device fixes are
	// the device's, added again (`staysDeletedIn`)
	const staysDeletedEntries = new Map<string, string>()
	const deletedButChanged = new Set<string>()
	const pendingTheirs = [theirsTree]
	for (let node = pendingTheirs.pop(); node; node = pendingTheirs.pop()) {
		for (const child of node.tree) {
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
			if (!baseNode) continue
			const changed = subtreeChanged({ from: baseNode, to: child, pairs: baseToTheirs })
			if (changed) deletedButChanged.add(child.id)
			else if (child.tagName === 'FCDA') staysDeletedEntries.set(child.id, node.id)
			else staysDeleted.add(child.id)
		}
	}

	const removedByTheirs = new Set<string>()
	const removedButChanged = new Set<string>()
	const pendingProject = [projectTree]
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
			removedByTheirs.add(child.id)
			if (subtreeChanged({ from: baseNode, to: child, pairs: baseToProject }))
				removedButChanged.add(child.id)
		}
	}

	return {
		projectToBase,
		baseById,
		theirsRoot: theirsTree,
		projectById,
		theirsById,
		fromDeviceTool: false,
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
 * source is the system's: neither counts. Types and values are compared as written: the semantic comparison is the
 * three-way's.
 */
export function subtreeChanged(params: SubtreeChangedParams): boolean {
	const { from, to, pairs } = params
	if (differsInContent({ from, to })) return true
	const fromChildren = walkedChildrenOf({ node: from }).filter(isCompared)
	const toChildren = walkedChildrenOf({ node: to }).filter(isCompared)
	const reached = new Set<string>()
	for (const child of fromChildren) {
		const counterpartId = pairs.get(child.id)
		const counterpart = toChildren.find((candidate) => candidate.id === counterpartId)
		if (!counterpart) return true
		reached.add(counterpart.id)
		if (subtreeChanged({ from: child, to: counterpart, pairs })) return true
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
	const { from, to } = params
	if (from.value.trim() !== to.value.trim()) return true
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
	basePairing: Pick<BasePairing, 'staysDeleted' | 'staysDeletedEntries'>
	/** What the device owns of them: put back, never left deleted (`NotPermittedEdits.deletions`). */
	deviceOwned: ReadonlySet<string>
	/** The data sets a fixed structure (the ownership policy's): their entries are put back whatever the file's kind. */
	fixedDataSets: ReadonlySet<string>
}): ReadonlySet<string> {
	const { basePairing, deviceOwned, fixedDataSets } = params
	const entries = [...basePairing.staysDeletedEntries]
		.filter(([, dataSetId]) => !fixedDataSets.has(dataSetId))
		.map(([id]) => id)
	return new Set([...basePairing.staysDeleted, ...entries].filter((id) => !deviceOwned.has(id)))
}
