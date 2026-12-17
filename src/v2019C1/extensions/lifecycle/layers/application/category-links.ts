import { CATEGORY_LINK, CATEGORY_TAG, COMPOSED_FUNCTION_LINK } from './category-links.constants'

import { toRef } from '@dialecte/core/helpers'

import { FUNCTION_REFERENCE_BY_CONTAINER } from '@/v2019C1/extensions/lifecycle/layers/function/satellites.constants'
import { landAt, landLevels } from '@/v2019C1/extensions/lifecycle/layers/topology'
import { resolveSatelliteMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import { readAttribute } from '@/v2019C1/helpers'
import { sortInDocumentOrder } from '@/v2019C1/helpers/document-order'

import type {
	CategoryIdentity,
	CategoryLinkRedirects,
	CategoryLinks,
	FlattenedTree,
	LinkedCategory,
	ReadCategoryLinksParams,
	ReadComposedFunctionCategoriesParams,
	RedirectLinkedCategoriesParams,
	ResolveCategoryLinkRedirectsParams,
} from './category-links.types'
import type { Config, Scl } from '@/v2019C1/config'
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
	return { ...none, named, namedRoots, identities, functionUuids }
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
		categories: categories[index] ?? [],
	}))
	return { ...links, functions }
}

/**
 * Where the categories the application's links name land for one instance, as the function layer reads them: function by
 * function, each template function paired with the function the instance holds of it (`resolveSatelliteMappings` over
 * `resolveFunctionSatellites`, the levels landing where that function sits), the answers merged, a locked one winning.
 * A link to a category classifying no function of the application is left as it is. Returns the redirect of each
 * template link onto the category it landed on.
 */
export async function resolveCategoryLinkRedirects(
	query: MappingReader,
	params: ResolveCategoryLinkRedirectsParams,
): Promise<CategoryLinkRedirects> {
	const { sourceQuery, links, instance, matchKey } = params
	const none: CategoryLinkRedirects = { redirectMappings: [] }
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
	for (const composed of links.functions) {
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
	}

	const targets = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const root of links.namedRoots) {
		const existing = mappings.get(root.id)?.existing
		if (existing) targets.set(root.id, toRef(existing) as Scl.Ref<Scl.ElementsOf>)
	}
	const redirectMappings = await redirectLinkedCategories(query, { links, targets, matchKey })
	return { redirectMappings }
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
 * The categories classifying each function (or one of its subfunctions), for several functions at once, in the order
 * given: the functions, their subfunctions, the references naming them, those references' ancestors and the document
 * order each read once for all of them, whatever their number.
 */
async function resolveFunctionSatellitesOfEach(
	query: Core.Query<Config>,
	params: { primaryRefs: readonly Scl.Ref<'Function'>[] },
): Promise<Scl.Ref<Scl.ElementsOf>[][]> {
	const { primaryRefs } = params
	if (primaryRefs.length === 0) return []

	const primaries = await query.any.getRecords([...primaryRefs])
	const descendants = await query.findDescendantsOfEach([...primaryRefs], {
		collect: 'SubFunction',
	})
	const uuidsByFunction = primaries.map(function uuidsOf(primary, index) {
		const subFunctions = descendants[index]?.SubFunction ?? []
		return new Set(
			[primary, ...subFunctions].flatMap(function uuidOf(record) {
				const uuid = record ? readAttribute({ record, name: 'uuid' }) : undefined
				return uuid ? [uuid] : []
			}),
		)
	})
	const uuids = [...new Set(uuidsByFunction.flatMap((byFunction) => [...byFunction]))]
	if (uuids.length === 0) return primaryRefs.map(() => [])

	const referrers = await query.any.findByAttributes({
		tagName: FUNCTION_REFERENCE_BY_CONTAINER.FunctionCategory,
		attributes: { functionUuid: uuids },
	})
	const ancestries = referrers.length > 0 ? await query.any.findAncestorsOfEach(referrers) : []

	const held = new Map<string, AnyTrackedRecord>()
	const containerIdsByUuid = new Map<string, Set<string>>()
	referrers.forEach(function holdContainer(referrer, index) {
		const container = (ancestries[index] ?? []).find(function isContainer(ancestor) {
			return ancestor.tagName === 'FunctionCategory'
		})
		const uuid = readAttribute({ record: referrer, name: 'functionUuid' })
		if (!container || !uuid) return
		held.set(container.id, container)
		const ids = containerIdsByUuid.get(uuid) ?? new Set<string>()
		ids.add(container.id)
		containerIdsByUuid.set(uuid, ids)
	})
	const ordered = await sortInDocumentOrder(query, { records: [...held.values()] })
	return uuidsByFunction.map(function satellitesOf(byFunction) {
		const ids = new Set(
			[...byFunction].flatMap((uuid) => [...(containerIdsByUuid.get(uuid) ?? [])]),
		)
		return ordered
			.filter((container) => ids.has(container.id))
			.map((container) => toRef(container) as Scl.Ref<Scl.ElementsOf>)
	})
}

function emptyLinks(): CategoryLinks {
	const sourceReads: SourcePairingReads = { attributes: new Map(), identities: new Map() }
	return {
		named: [],
		namedRoots: [],
		identities: new Map(),
		functionUuids: [],
		functions: [],
		sourceReads,
	}
}

/** The levels a function sits in: the nearest of each of its ancestors, as the placement reads them. */
function structureOf(params: {
	record: AnyTrackedRecord
	ancestors: readonly AnyTrackedRecord[]
}): TargetStructure {
	const chain = [params.record, ...params.ancestors]
	const structure: TargetStructure = {}
	for (const tagName of ['Substation', 'VoltageLevel', 'Bay'] as const) {
		const level = chain.find((record) => record.tagName === tagName)
		if (level) structure[tagName] = level as never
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
