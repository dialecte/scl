import { CATEGORY_LINK, CATEGORY_TAG, COMPOSED_FUNCTION_LINK } from './category-links.constants'

import { toRef } from '@dialecte/core/helpers'

import { findComposedFunctionRefs } from '@/v2019C1/extensions/lifecycle/instance'
import { resolveFunctionSatellites } from '@/v2019C1/extensions/lifecycle/layers/function'
import { landAt } from '@/v2019C1/extensions/lifecycle/layers/topology'
import { resolveSatelliteMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	CategoryIdentity,
	CategoryLinkRedirects,
	CategoryLinks,
	CategoryMappingReading,
	ComposedFunctionCategories,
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
	const uuids = uuidsNamedBy({ nodes: flattenTree({ root: tree }), link: CATEGORY_LINK })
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
	const linkNodes = flattenTree({ root: tree }).filter(
		(node) => node.tagName === CATEGORY_LINK.refTag,
	)
	const linkIdsByUuid = groupIdsByUuid({ nodes: linkNodes, attribute: CATEGORY_LINK.uuidAttr })
	const identities = new Map(
		chains.flat().map((record) => [record.id, readCategoryIdentity(record)] as const),
	)
	const roots = new Map(named.map((link) => [link.chain[0]?.id ?? '', link.chain[0]] as const))
	const namedRoots = [...roots.values()].flatMap((root) => (root ? [root] : []))
	return { ...none, named, namedRoots, identities, linkIdsByUuid }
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
	const { applicationRef, links } = params
	if (links.named.length === 0) return links
	const tree = await query.any.getTree(applicationRef)
	if (!tree) return links
	const functionRefs = await findComposedFunctionRefs(query, applicationRef)
	const functions = await Promise.all(
		functionRefs.map((functionRef) => readComposedFunction({ query, functionRef })),
	)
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

	let mappings: ReadonlyMap<string, ResolvedMapping> = new Map()
	const classifyingIds = new Set<string>()
	const landings = [...applicationLandings]
	for (const composed of links.functions) {
		const reading = await readFunctionMappings(query, {
			sourceQuery,
			links,
			composed,
			instanceFunction: heldFunctions.get(composed.uuid),
			applicationLandings,
			templateLevels: params.templateLevels,
			matchKey,
			decisionMappings: params.decisionMappings,
		})
		mappings = mergeMappings({ merged: mappings, next: reading.mappings })
		for (const id of reading.heldIds) classifyingIds.add(id)
		landings.push(...reading.landings)
	}

	const targets = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const root of links.namedRoots) {
		const existing = mappings.get(root.id)?.existing
		if (existing) targets.set(root.id, toRef(existing) as Scl.Ref<Scl.ElementsOf>)
	}
	const redirectMappings = await redirectLinkedCategories(query, {
		sourceQuery,
		links,
		targets,
		matchKey,
	})
	return { redirectMappings }
}

/**
 * The redirect of each category the application's links name onto the project category its root is mapped onto
 * (`targets`, by the root's record id), and, below it, of each sub-category onto the one of the mapped category created
 * from it, else the one of its name. A sub-category with no counterpart is left: it is added, and its links follow.
 */
export async function redirectLinkedCategories(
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

function emptyLinks(): CategoryLinks {
	const sourceReads: SourcePairingReads = { attributes: new Map(), identities: new Map() }
	return {
		named: [],
		namedRoots: [],
		identities: new Map(),
		linkIdsByUuid: new Map(),
		functions: [],
		sourceReads,
	}
}

/** A function the template composes and the categories classifying it. */
async function readComposedFunction(params: {
	query: Core.Query<Config>
	functionRef: Scl.Ref<'Function'>
}): Promise<ComposedFunctionCategories> {
	const { query, functionRef } = params
	const uuid = (await query.any.getAttribute(functionRef, { name: 'uuid' })) ?? ''
	const categories = await resolveFunctionSatellites(query, { primaryRef: functionRef })
	return { uuid, ref: functionRef, categories }
}

/** What one template function maps its categories onto for one instance, read as the function layer reads it. */
async function readFunctionMappings(
	query: MappingReader,
	params: {
		sourceQuery: Core.Query<Config>
		links: CategoryLinks
		composed: ComposedFunctionCategories
		instanceFunction: AnyTrackedRecord | undefined
		applicationLandings: readonly RedirectMapping[]
		templateLevels: ResolveCategoryLinkRedirectsParams['templateLevels']
		matchKey: ResolveCategoryLinkRedirectsParams['matchKey']
		decisionMappings: ResolveCategoryLinkRedirectsParams['decisionMappings']
	},
): Promise<CategoryMappingReading> {
	const { sourceQuery, links, composed, instanceFunction } = params
	const empty: CategoryMappingReading = { mappings: new Map(), heldIds: [], landings: [] }
	if (composed.categories.length === 0 && !instanceFunction) return empty
	// the function the instance holds of it, where it sits; a function the template gained lands as the application does
	const landings = instanceFunction
		? await landAt(query, { levels: params.templateLevels, at: instanceFunction })
		: params.applicationLandings
	const held = instanceFunction
		? await resolveFunctionSatellites(query, {
				primaryRef: {
					tagName: instanceFunction.tagName,
					id: instanceFunction.id,
				} as Scl.Ref<'Function'>,
			})
		: []
	const mappings = await resolveSatelliteMappings(query, {
		sourceQuery,
		satelliteRefs: composed.categories,
		instanceSatelliteRefs: held,
		decisionMappings: params.decisionMappings,
		matchKey: params.matchKey,
		landings,
		sourceReads: links.sourceReads,
	})
	return { mappings, heldIds: held.flatMap((ref) => (ref.id ? [ref.id] : [])), landings }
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
