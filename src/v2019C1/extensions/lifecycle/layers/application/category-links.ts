import { CATEGORY_LINK, CATEGORY_TAG, COMPOSED_FUNCTION_LINK } from './category-links.constants'

import { toRef } from '@dialecte/core/helpers'

import {
	addDependency,
	addedNodes,
} from '@/v2019C1/extensions/lifecycle/engine/link-placement-dependencies'
import { resolveFunctionSatellitesOfEach } from '@/v2019C1/extensions/lifecycle/layers/function'
import { landAt, landLevels } from '@/v2019C1/extensions/lifecycle/layers/topology'
import { resolveSatelliteMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import { isTopologyLevel, readAttribute } from '@/v2019C1/helpers'

import type {
	CategoryIdentity,
	CategoryLinkRedirects,
	CategoryLinks,
	ComposedFunctionCategories,
	FlattenedTree,
	LinkedCategory,
	ReadCategoryLinksParams,
	ReadComposedFunctionCategoriesParams,
	RedirectLinkedCategoriesParams,
	ResolveCategoryLinkRedirectsParams,
} from './category-links.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionGroup } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ResolvedMapping } from '@/v2019C1/extensions/lifecycle/mapping'
import type {
	MappingReader,
	SourcePairingReads,
	StoredRef,
} from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { TargetStructure } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * The categories (and sub-categories) the template application's category links name: read once per report or apply,
 * whatever the number of instances, and nothing of a category the application does not name.
 */
export async function readCategoryLinks(
	query: Core.Query<Config>,
	params: ReadCategoryLinksParams,
): Promise<CategoryLinks> {
	const none = emptyLinks()
	const tree = await query.any.getTree(params.applicationRef)
	if (!tree) return none
	const nodes = flattenTree({ root: tree })
	const uuids = uuidsNamedBy({ nodes, link: CATEGORY_LINK })
	if (uuids.length === 0) return none

	const found = await findCategories(query, { uuids })
	const ancestries = await query.any.findAncestorsOfEach(found)
	const chains = found.map((record, index) => [
		...(ancestries[index] ?? []).filter(isCategory).reverse(),
		record,
	])
	const named = chains.flatMap(function describe(chain): LinkedCategory[] {
		const [root] = chain
		const record = chain[chain.length - 1]
		if (!root || !record || root.tagName !== CATEGORY_TAG) return []
		return [
			{
				uuid: readAttribute({ record, name: 'uuid', defaults: 'none' }),
				chain: chain.map(toStoredRef),
			},
		]
	})
	const identities = new Map(
		chains.flat().map((record) => [record.id, readCategoryIdentity(record)] as const),
	)
	const roots = new Map(named.map((link) => [link.chain[0]?.id ?? '', link.chain[0]] as const))
	const namedRoots = [...roots.values()].flatMap((root) => (root ? [root] : []))
	const functionUuids = uuidsNamedBy({ nodes, link: COMPOSED_FUNCTION_LINK })
	const linkIdsByUuid = groupIdsByUuid({
		nodes: nodes.filter((node) => node.tagName === CATEGORY_LINK.refTag),
		attribute: CATEGORY_LINK.uuidAttr,
	})
	const functionReferenceIds = groupIdsByUuid({
		nodes: nodes.filter((node) => node.tagName === COMPOSED_FUNCTION_LINK.refTag),
		attribute: COMPOSED_FUNCTION_LINK.uuidAttr,
	})
	return {
		...none,
		named,
		namedRoots,
		identities,
		functionUuids,
		linkIdsByUuid,
		functionReferenceIds,
	}
}

/**
 * The functions the template composes with the categories classifying each, read as the function layer reads them
 * (`resolveFunctionSatellites`): what an instance's categories are paired with, function by function. A link to a
 * category classifying none of them is not resolved here: it is left as it is. Read once per report or apply.
 */
export async function readComposedFunctionCategories(
	query: Core.Query<Config>,
	params: ReadComposedFunctionCategoriesParams,
): Promise<CategoryLinks> {
	const { links } = params
	if (links.named.length === 0 || links.functionUuids.length === 0) return links
	// the functions the application composes, found by their uuids in one read, in the order the application names them
	const found = await query.any.findByAttributes({
		tagName: 'Function',
		attributes: { uuid: [...links.functionUuids] },
	})
	const byUuid = new Map<string, AnyTrackedRecord>()
	for (const record of found) {
		const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
		if (!byUuid.has(uuid)) byUuid.set(uuid, record)
	}
	const composed = links.functionUuids.flatMap((uuid) => {
		const record = byUuid.get(uuid)
		return record
			? [{ uuid, ref: { tagName: 'Function', id: record.id } as Scl.Ref<'Function'> }]
			: []
	})
	const categories = await resolveFunctionSatellitesOfEach(query, {
		primaryRefs: composed.map(({ ref }) => ref),
	})
	const functions = composed.map(({ uuid }, index) => ({
		uuid,
		referenceIds: links.functionReferenceIds.get(uuid) ?? [],
		categories: categories[index] ?? [],
	}))
	return { ...links, functions }
}

/**
 * Where the categories the application's links name land for one instance, as the function layer reads them: function by
 * function, each template function paired with the function the instance holds of it (`resolveSatelliteMappings` over
 * `resolveFunctionSatellites`, the levels landing where that function sits), the answers merged, a locked one winning.
 * The categories of a function the instance's selection of functional variants leaves out are paired apart, against the
 * categories the instance's own links name that classify none of the functions it holds, by lineage, a shared reference
 * or name, never "the only one left": a link nothing proves is set aside (not compared) and the instance's own link
 * standing in its place is kept. A link to a
 * category classifying no function of the application is left as it is. Returns the redirect of each template link onto
 * the category it landed on, and what is left to decide.
 */
export async function resolveCategoryLinkRedirects(
	query: MappingReader,
	params: ResolveCategoryLinkRedirectsParams,
): Promise<CategoryLinkRedirects> {
	const { sourceQuery, links, instance, matchKey } = params
	const none: CategoryLinkRedirects = {
		redirectMappings: [],
		setAsideLinkIds: new Set(),
		keptInstanceLinkIds: new Set(),
	}
	if (links.named.length === 0) return none

	const tree = await query.any.getTree(toRef(instance))
	if (!tree) return none
	const nodes = flattenTree({ root: tree })
	const heldFunctions = await findHeldFunctions(query, { nodes, matchKey })
	const applicationLandings = await landAt(query, { levels: params.templateLevels, at: instance })

	// what the instance holds of each function: where each sits and the categories classifying it, read for all of them
	const heldRecords = links.functions.map((composed) => heldFunctions.get(composed.uuid))
	const present = heldRecords.filter((record): record is AnyTrackedRecord => record !== undefined)
	const heldAncestries = present.length > 0 ? await query.any.findAncestorsOfEach(present) : []
	const heldCategories = await resolveFunctionSatellitesOfEach(query, {
		primaryRefs: present.map((record) => toRef(record) as Scl.Ref<'Function'>),
	})
	const heldByFunction = new Map(
		present.map((record, index) => [
			record.id,
			{
				landings: landLevels({
					levels: params.templateLevels,
					structure: structureOf({ record, ancestors: heldAncestries[index] ?? [] }),
				}),
				categories: heldCategories[index] ?? [],
			},
		]),
	)
	let mappings: ReadonlyMap<string, ResolvedMapping> = new Map()
	// one function at a time: the update rule pairs each composed function on its own, and one pairing for all would change
	// the answer when the functions sit on different levels
	const classifyingIds = new Set<string>()
	const landings = [...applicationLandings]
	const [kept, leftOut] = partitionFunctions({ links, selection: params.selection })
	for (const composed of kept) {
		const instanceFunction = heldFunctions.get(composed.uuid)
		if (composed.categories.length === 0 && !instanceFunction) continue
		// the function the instance holds of it, where it sits; a function the template gained lands as the application does
		const held = instanceFunction ? heldByFunction.get(instanceFunction.id) : undefined
		const answer = await resolveSatelliteMappings(query, {
			sourceQuery,
			satelliteRefs: composed.categories,
			instanceSatelliteRefs: held?.categories ?? [],
			decisionMappings: params.decisionMappings,
			matchKey,
			landings: held?.landings ?? applicationLandings,
			sourceReads: links.sourceReads,
		})
		mappings = mergeMappings({ merged: mappings, next: answer })
		for (const ref of held?.categories ?? []) if (ref.id) classifyingIds.add(ref.id)
		landings.push(...(held?.landings ?? applicationLandings))
	}

	// a category only a left-out function classifies still classifies a function of the template
	const keptIds = new Set(kept.flatMap((composed) => composed.categories.map((ref) => ref.id)))
	const leftOutCategories = [
		...new Map(
			leftOut
				.flatMap((composed) => composed.categories)
				.filter(
					(ref) => !keptIds.has(ref.id) && links.namedRoots.some((root) => root.id === ref.id),
				)
				.map((ref) => [ref.id, ref] as const),
		).values(),
	]
	if (leftOutCategories.length > 0) {
		const candidates = await findUnclassifyingInstanceCategories(query, { nodes, classifyingIds })
		const answer = await resolveSatelliteMappings(query, {
			sourceQuery,
			satelliteRefs: leftOutCategories,
			instanceSatelliteRefs: candidates,
			decisionMappings: params.decisionMappings,
			matchKey,
			landings,
			sourceReads: links.sourceReads,
			pairsTheOnlyLeft: false,
		})
		mappings = mergeMappings({ merged: mappings, next: answer })
	}

	const targets = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const root of links.namedRoots) {
		const existing = mappings.get(root.id)?.existing
		if (existing) targets.set(root.id, toRef(existing) as Scl.Ref<Scl.ElementsOf>)
	}
	const redirectMappings = await redirectLinkedCategories(query, { links, targets, matchKey })
	const setAsideLinkIds = findSetAsideLinks({
		links,
		leftOutCategories: leftOutCategories.flatMap(toStoredId),
		redirectMappings,
	})
	if (setAsideLinkIds.size === 0) return { ...none, redirectMappings }
	const keptInstanceLinkIds = await findStandInLinks(query, { links, nodes, redirectMappings })
	return { redirectMappings, setAsideLinkIds, keptInstanceLinkIds }
}

/**
 * The template links to a category only left-out functions classify (or to a sub-category of one) that landed on nothing:
 * nothing proves the project's category, so the link is set aside: not compared, nothing listed nor written for it.
 */
function findSetAsideLinks(params: {
	links: CategoryLinks
	leftOutCategories: readonly string[]
	redirectMappings: readonly RedirectMapping[]
}): ReadonlySet<string> {
	const { links, leftOutCategories, redirectMappings } = params
	const leftOutIds = new Set(leftOutCategories)
	const redirected = new Set(redirectMappings.map((redirect) => redirect.sourceUuid))
	const open = links.named.filter(
		(named) => leftOutIds.has(named.chain[0]?.id ?? '') && !redirected.has(named.uuid),
	)
	return new Set(open.flatMap((named) => links.linkIdsByUuid.get(named.uuid) ?? []))
}

/**
 * The instance's own links that no template link pairs: what stands in place of a set-aside link. They are kept, never
 * listed as removed: one such link or several, none is lost (a link the user wanted gone may stay).
 */
async function findStandInLinks(
	query: MappingReader,
	params: {
		links: CategoryLinks
		nodes: FlattenedTree
		redirectMappings: readonly RedirectMapping[]
	},
): Promise<ReadonlySet<string>> {
	const { links, nodes, redirectMappings } = params
	const instanceLinks = nodes.filter((node) => node.tagName === CATEGORY_LINK.refTag)
	const uuids = uuidsNamedBy({ nodes, link: CATEGORY_LINK })
	const found = uuids.length > 0 ? await findCategories(query, { uuids }) : []
	const idByUuid = new Map(
		found.map(
			(record) => [readAttribute({ record, name: 'uuid', defaults: 'none' }), record.id] as const,
		),
	)
	const templateUuids = new Set(links.named.map((named) => named.uuid))
	const pairedIds = new Set(redirectMappings.map((redirect) => redirect.target.id))
	const standIns = instanceLinks.filter(function isUnpaired(link) {
		const uuid = readAttribute({ record: link, name: CATEGORY_LINK.uuidAttr, defaults: 'none' })
		return !templateUuids.has(uuid) && !pairedIds.has(idByUuid.get(uuid) ?? '')
	})
	return new Set(standIns.map((link) => link.id))
}

/**
 * The redirect of each category the application's links name onto the project category its root is mapped onto
 * (`targets`, by the root's record id), and, below it, of each sub-category onto the one of the mapped category created
 * from it, else the one of its name. A sub-category with no counterpart is left: it is added, and its links follow.
 */
async function redirectLinkedCategories(
	query: MappingReader,
	params: RedirectLinkedCategoriesParams,
): Promise<RedirectMapping[]> {
	const { links, matchKey } = params
	const mapped = links.namedRoots.flatMap((root) => {
		const target = params.targets.get(root.id)
		return target ? [{ root, target }] : []
	})
	const [, subTag] = CATEGORY_LINK.targetTags
	const below = await query.any.findDescendantsOfEach(mapped.map(({ target }) => target))
	const subsByRoot = new Map(
		mapped.map(({ root }, index) => [root.id, below[index]?.[subTag] ?? []] as const),
	)
	const redirects: RedirectMapping[] = mapped.flatMap(({ root, target }) => {
		const sourceUuid = links.identities.get(root.id)?.uuid
		return sourceUuid ? [{ sourceUuid, target }] : []
	})
	const done = new Set<string>()
	for (const { chain } of links.named) {
		const [root] = chain
		const rootTarget = mapped.find((entry) => entry.root.id === root?.id)?.target
		const candidates = subsByRoot.get(root?.id ?? '') ?? []
		let held: Scl.Ref<Scl.ElementsOf> | undefined = rootTarget
		for (const source of chain.slice(1)) {
			const match = held
				? pairSubCategory({ links, source, parentId: held.id ?? '', candidates, matchKey })
				: undefined
			held = match ? (toRef(match) as Scl.Ref<Scl.ElementsOf>) : undefined
			const sourceUuid = links.identities.get(source.id)?.uuid
			if (!held || !sourceUuid || done.has(source.id)) continue
			done.add(source.id)
			redirects.push({ sourceUuid, target: held })
		}
	}
	return redirects
}

/**
 * Make each added link to a category depend on the group adding that category (or the sub-category it names, with the
 * category it sits in): accepting the link while that group is skipped is refused before anything is written
 * (`assertDecisionsCoherent`), where it would write a link naming no element. The group adding the category depends in
 * turn on the one adding a function it classifies, so a link never outlives the category or the function.
 * `groups` are those of ONE instance: its own, those of the functions placed for it, and those of the functions it
 * shares with others. Another instance adding the same category is no reason to keep this instance's link.
 */
export async function linkToAddedCategories(
	sourceQuery: Core.Query<Config>,
	params: { groups: readonly DecisionGroup[] },
): Promise<void> {
	const { groups } = params
	const links = groups.filter(function addsALink(group) {
		return (
			group.primary.change === 'added' &&
			group.primary.tagName === CATEGORY_LINK.refTag &&
			group.primary.sourceRef !== undefined
		)
	})
	if (links.length === 0) return
	const linkRecords = await sourceQuery.any.getRecords(
		links.map((group) => toRef(group.primary.sourceRef!) as Scl.Ref<Scl.ElementsOf>),
	)
	const addedCategories = groups.flatMap(function categoriesAdded(group) {
		return [...addedNodes(group)]
			.filter(
				(node) =>
					(CATEGORY_LINK.targetTags as readonly string[]).includes(node.tagName) && node.sourceRef,
			)
			.map((node) => ({ group, ref: toRef(node.sourceRef!) as Scl.Ref<Scl.ElementsOf> }))
	})
	const categoryRecords = await sourceQuery.any.getRecords(addedCategories.map(({ ref }) => ref))
	const addingGroupByUuid = new Map<string, DecisionGroup>()
	categoryRecords.forEach(function holdByUuid(record, index) {
		const uuid = record ? readAttribute({ record, name: 'uuid', defaults: 'none' }) : undefined
		const group = addedCategories[index]?.group
		if (uuid && group && !addingGroupByUuid.has(uuid)) addingGroupByUuid.set(uuid, group)
	})
	links.forEach(function dependOnTheCategory(link, index) {
		const record = linkRecords[index]
		const uuid = record
			? readAttribute({ record, name: CATEGORY_LINK.uuidAttr, defaults: 'none' })
			: undefined
		const dependency = uuid ? addingGroupByUuid.get(uuid) : undefined
		if (dependency && dependency !== link) addDependency({ group: link, dependency })
	})
}

function toStoredId(ref: { id?: string }): string[] {
	return ref.id ? [ref.id] : []
}

function emptyLinks(): CategoryLinks {
	const sourceReads: SourcePairingReads = { attributes: new Map(), identities: new Map() }
	return {
		named: [],
		namedRoots: [],
		identities: new Map(),
		functionUuids: [],
		linkIdsByUuid: new Map(),
		functionReferenceIds: new Map(),
		functions: [],
		sourceReads,
	}
}

/** The levels a function sits in: the nearest of each of its ancestors, as the placement reads them. */
function structureOf(params: {
	record: AnyTrackedRecord
	ancestors: readonly AnyTrackedRecord[]
}): TargetStructure {
	const structure: TargetStructure = {}
	for (const record of [params.record, ...params.ancestors]) {
		// the nearest level of each kind, the record itself first
		if (isTopologyLevel(record.tagName) && !structure[record.tagName])
			structure[record.tagName] = record as never
	}
	return structure
}

/** An answer joins the merged one: a locked mapping stays, one naming an element is kept over one naming none. */
function mergeMappings(params: {
	merged: ReadonlyMap<string, ResolvedMapping>
	next: ReadonlyMap<string, ResolvedMapping>
}): ReadonlyMap<string, ResolvedMapping> {
	const result = new Map(params.merged)
	for (const [id, next] of params.next) {
		const previous = result.get(id)
		if (previous?.locked) continue
		if (previous?.existing && !next.existing) continue
		result.set(id, next)
	}
	return result
}

/** The functions the instance application refers to, by the uuid of the template function each was made from. */
async function findHeldFunctions(
	query: MappingReader,
	params: { nodes: FlattenedTree; matchKey: ResolveCategoryLinkRedirectsParams['matchKey'] },
): Promise<Map<string, AnyTrackedRecord>> {
	const uuids = uuidsNamedBy({ nodes: params.nodes, link: COMPOSED_FUNCTION_LINK })
	if (uuids.length === 0) return new Map()
	const functions = await query.any.findByAttributes({
		tagName: 'Function',
		attributes: { uuid: uuids },
	})
	const held = new Map<string, AnyTrackedRecord>()
	for (const record of functions) {
		const lineage = readAttribute({ record, name: params.matchKey, defaults: 'none' })
		if (lineage && !held.has(lineage)) held.set(lineage, record)
	}
	return held
}

/** The categories the instance's own links name that classify none of the functions it holds. */
async function findUnclassifyingInstanceCategories(
	query: MappingReader,
	params: { nodes: FlattenedTree; classifyingIds: ReadonlySet<string> },
): Promise<StoredRef[]> {
	const uuids = uuidsNamedBy({ nodes: params.nodes, link: CATEGORY_LINK })
	if (uuids.length === 0) return []
	const found = await findCategories(query, { uuids })
	const ancestries = await query.any.findAncestorsOfEach(found)
	const roots = new Map<string, StoredRef>()
	found.forEach(function rootOf(record, index) {
		const root =
			record.tagName === CATEGORY_TAG ? record : (ancestries[index] ?? []).find(isCategory)
		if (root && !params.classifyingIds.has(root.id)) roots.set(root.id, toStoredRef(root))
	})
	return [...roots.values()]
}

/** The categories and sub-categories carrying one of the uuids: one read per tag a link may name. */
async function findCategories(
	query: MappingReader | Core.Query<Config>,
	params: { uuids: string[] },
): Promise<AnyTrackedRecord[]> {
	const { uuids } = params
	const [categoryTag, subTag] = CATEGORY_LINK.targetTags
	const [categories, subs] = await Promise.all([
		query.any.findByAttributes({ tagName: categoryTag, attributes: { uuid: uuids } }),
		query.any.findByAttributes({ tagName: subTag, attributes: { uuid: uuids } }),
	])
	return [...categories, ...subs]
}

/** The sub-category of the mapped category made from the source one (lineage), else the only one of its name. */
function pairSubCategory(params: {
	links: CategoryLinks
	source: StoredRef
	parentId: string
	/** Every sub-category below the mapped root: those directly below `parentId` are the ones paired. */
	candidates: readonly AnyTrackedRecord[]
	matchKey: ResolveCategoryLinkRedirectsParams['matchKey']
}): AnyTrackedRecord | undefined {
	const { links, source, parentId, matchKey } = params
	const identity = links.identities.get(source.id)
	const children = params.candidates.filter((candidate) => candidate.parent?.id === parentId)
	const byLineage = children.filter(
		(candidate) =>
			identity?.uuid &&
			readAttribute({ record: candidate, name: matchKey, defaults: 'none' }) === identity.uuid,
	)
	if (byLineage.length > 0) return byLineage.length === 1 ? byLineage[0] : undefined
	const byName = children.filter(
		(candidate) =>
			readAttribute({ record: candidate, name: 'name', defaults: 'none' }) === identity?.name,
	)
	return byName.length === 1 ? byName[0] : undefined
}

/** The composed functions the instance keeps, and those its selection of functional variants leaves out. */
function partitionFunctions(params: {
	links: CategoryLinks
	selection: ResolveCategoryLinkRedirectsParams['selection']
}): [ComposedFunctionCategories[], ComposedFunctionCategories[]] {
	const { links, selection } = params
	return [
		links.functions.filter((composed) => !isLeftOut(composed)),
		links.functions.filter(isLeftOut),
	]

	function isLeftOut(composed: ComposedFunctionCategories): boolean {
		return (
			selection !== undefined &&
			composed.referenceIds.length > 0 &&
			composed.referenceIds.every((id) => selection.leftOut.has(id))
		)
	}
}

/** The uuids a link names among the nodes of a tree, each once. */
function uuidsNamedBy(params: {
	nodes: FlattenedTree
	link: { refTag: string; uuidAttr: string }
}): string[] {
	const { nodes, link } = params
	const uuids = nodes.flatMap((node) =>
		node.tagName === link.refTag
			? [readAttribute({ record: node, name: link.uuidAttr, defaults: 'none' })]
			: [],
	)
	return [...new Set(uuids.filter(Boolean))]
}

/** Every node of a tree, the root first. */
function flattenTree(params: { root: AnyTreeRecord }): AnyTreeRecord[] {
	const nodes: AnyTreeRecord[] = []
	const pending = [params.root]
	for (let node = pending.pop(); node; node = pending.pop()) {
		nodes.push(node)
		pending.push(...[...node.tree].reverse())
	}
	return nodes
}

function isCategory(record: { tagName: string }): boolean {
	return (CATEGORY_LINK.targetTags as readonly string[]).includes(record.tagName)
}

function toStoredRef(record: AnyTrackedRecord): StoredRef {
	return toRef(record) as StoredRef
}

function readCategoryIdentity(record: AnyTrackedRecord): CategoryIdentity {
	return {
		uuid: readAttribute({ record, name: 'uuid', defaults: 'none' }),
		name: readAttribute({ record, name: 'name', defaults: 'none' }),
	}
}

/** The record ids of the nodes, by the uuid one of their attributes holds. */
function groupIdsByUuid(params: {
	nodes: FlattenedTree
	attribute: string
}): ReadonlyMap<string, readonly string[]> {
	const grouped = Map.groupBy(params.nodes, (node) =>
		readAttribute({ record: node, name: params.attribute, defaults: 'none' }),
	)
	return new Map([...grouped].map(([uuid, nodes]) => [uuid, nodes.map((node) => node.id)] as const))
}
