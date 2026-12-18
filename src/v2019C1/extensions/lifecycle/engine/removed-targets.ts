import { isSupervisionLn } from './change-ownership'
import { classifyUnmatched } from './removal-base'
import { SATELLITE_BACK_REFERENCES, SATELLITE_TARGET_TAGS } from './removed-targets.constants'

import { uuidsNamedBy } from '@/v2019C1/extensions/reference/query/find/named-targets'
import { PROVENANCE_ANCHOR_KIND_BY_TAG } from '@/v2019C1/extensions/reference/query/provenance/get-provenance.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	NamesRemovedTargetParams,
	ReadRemovedTargetsParams,
	RemovedTargets,
} from './removed-targets.types'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * The uuids of the project's elements this update removes, read once before the walk from the two trees in hand: the
 * elements of the instance carrying a lineage the newer version no longer holds (`classifyUnmatched`, so a level of the
 * unit and the project's own supervision stay out), the functions the instance's `FunctionRef`s name that the newer
 * version no longer composes, and the satellites the instance's references name that carry the lineage of an element
 * the newer version's document no longer holds. A target another template placed, or one outside the instance, is in
 * none of them: the project's reference to it is not removed with anything. Empty unless the removal base is a lineage.
 */
export async function readRemovedTargets(
	params: ReadRemovedTargetsParams,
): Promise<RemovedTargets> {
	if (params.removalBase.kind !== 'lineage') return new Set()
	const composed = new Set(namedFunctionUuids(params.sourceTree))
	const retired = await retiredSatellites(params)
	const dropped = await droppedFunctions({ composed, params })
	return new Set([...removedWithin({ node: params.instanceTree, params }), ...dropped, ...retired])
}

/** Whether a reference of the instance names an element this update removes. */
export function namesRemovedTarget(params: NamesRemovedTargetParams): boolean {
	if (params.removedTargets.size === 0) return false
	return uuidsNamedBy(params.node).some((named) => params.removedTargets.has(named.uuid))
}

/**
 * A satellite made for the instance by the template, which the newer version's document no longer holds, is retired by
 * this update: it carries the lineage of an element the document lacks and holds a reference naming an element of the
 * instance. A satellite another template placed carries a lineage this document never held too, but serves nothing of
 * this instance: the project's link to it is its own. What the document holds of each satellite tag is read once,
 * whatever the number of references; an element of the project's own (no lineage) is never retired. A category another
 * template placed that the project also classifies a function of the instance under reads as made for the instance:
 * nothing in a satellite records the template that placed it.
 */
async function retiredSatellites(params: ReadRemovedTargetsParams): Promise<string[]> {
	const candidates = [...params.targetLineages].filter(([, carriers]) =>
		carriers.some((carrier) => carrier.lineage && SATELLITE_TARGET_TAGS.has(carrier.tagName)),
	)
	if (candidates.length === 0) return []
	const tags = new Set(
		candidates.flatMap(([, carriers]) =>
			carriers
				.map((carrier) => carrier.tagName)
				.filter((tagName) => SATELLITE_TARGET_TAGS.has(tagName)),
		),
	)
	// dialecte-allow query-in-loop: one read per satellite tag (a few at most): core reads one tag per call
	const reads = [...tags].map((tagName) => params.sourceQuery.any.getRecordsByTagName(tagName))
	const found = await Promise.all(reads)
	const held = new Set(
		found.flat().flatMap((record) => {
			const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
			return uuid ? [uuid] : []
		}),
	)
	const dropped = candidates
		.filter(([, carriers]) =>
			carriers.some(
				(carrier) =>
					SATELLITE_TARGET_TAGS.has(carrier.tagName) &&
					carrier.lineage !== undefined &&
					!held.has(carrier.lineage),
			),
		)
		.map(([uuid]) => uuid)
	if (dropped.length === 0) return []
	const madeForTheInstance = await satellitesMadeForTheInstance(params)
	return dropped.filter((uuid) => madeForTheInstance.has(uuid))
}

/**
 * The uuids of the satellites of the project holding a reference that names an element of the instance (or a function it
 * composes): one read per kind of reference and one read of the ancestors of what they found, whatever the number of
 * satellites.
 */
async function satellitesMadeForTheInstance(
	params: ReadRemovedTargetsParams,
): Promise<Set<string>> {
	const scope = [
		...new Set([
			...uuidsOfSubtree(params.instanceTree),
			...namedFunctionUuids(params.instanceTree),
		]),
	]
	const reads = SATELLITE_BACK_REFERENCES.map((link) =>
		// dialecte-allow query-in-loop: one read per kind of reference (five at most): core reads one tag per call
		params.targetQuery.any.findByAttributes({
			tagName: link.referenceTag,
			attributes: { [link.uuidAttribute]: scope },
		}),
	)
	const found = await Promise.all(reads)
	const referrers = found.flatMap((records, index) =>
		records.map((record) => ({ record, container: SATELLITE_BACK_REFERENCES[index]?.container })),
	)
	if (referrers.length === 0) return new Set()
	const ancestries = await params.targetQuery.any.findAncestorsOfEach(
		referrers.map((referrer) => referrer.record),
	)
	return new Set(
		referrers.flatMap((referrer, index) => {
			const holder = (ancestries[index] ?? []).find(
				(ancestor) => ancestor.tagName === referrer.container,
			)
			const uuid = holder ? readAttribute({ record: holder, name: 'uuid', defaults: 'none' }) : ''
			return uuid ? [uuid] : []
		}),
	)
}

/** What the subtree of `node` holds that this update removes: see `readRemovedTargets`. */
function removedWithin(args: { node: AnyTreeRecord; params: ReadRemovedTargetsParams }): string[] {
	const { node, params } = args
	return node.tree.flatMap((child): string[] => {
		const lineage = readAttribute({ record: child, name: params.matchKey, defaults: 'none' })
		if (!lineage || params.sourceUuids.has(lineage) || params.pairedInstanceIds.has(child.id))
			return removedWithin({ node: child, params })
		const change = classifyUnmatched({
			tagName: child.tagName,
			lineage,
			inSource: false,
			removalBase: params.removalBase,
			instanceId: child.id,
			keepsOwn: params.keepsSupervision && isSupervisionLn(child),
		})
		// the project's own, or a level of the unit: not this update's to remove, nor what it holds
		return change === 'removed' ? uuidsOfSubtree(child) : []
	})
}

/**
 * The functions the instance's `FunctionRef`s name that go: the newer version composes no function of their lineage and
 * they were not placed from a file of their own (a function another template placed records its file and is that
 * file's to update, never this one's to remove).
 */
async function droppedFunctions(args: {
	composed: ReadonlySet<string>
	params: ReadRemovedTargetsParams
}): Promise<string[]> {
	const { composed, params } = args
	const candidates = namedFunctionUuids(params.instanceTree).filter((functionUuid) =>
		(params.targetLineages.get(functionUuid) ?? []).some(
			(target) =>
				target.tagName === 'Function' &&
				target.lineage !== undefined &&
				!composed.has(target.lineage) &&
				!params.sourceUuids.has(target.lineage),
		),
	)
	if (candidates.length === 0) return []
	// one read of the project's functions, whatever the number of candidates
	const wanted = new Set(candidates)
	const functions = (await params.targetQuery.any.getRecordsByTagName('Function')).filter(
		(record) => wanted.has(readAttribute({ record, name: 'uuid', defaults: 'none' })),
	)
	const ownUuids = await ownProvenanceUuids({ query: params.targetQuery, functions })
	return candidates.filter((functionUuid) => !ownUuids.has(functionUuid))
}

/**
 * The uuids of the functions that record a file of their own: the `SclFileReference`s below the functions, read once,
 * each one theirs when no nearer element recording a file holds it.
 */
// dialecte-allow duplicate-read: one read of the references below all the candidate functions, where findOwnProvenance reads one tree per element
async function ownProvenanceUuids(args: {
	query: ReadRemovedTargetsParams['targetQuery']
	functions: readonly AnyTrackedRecord[]
}): Promise<Set<string>> {
	const { query, functions } = args
	if (functions.length === 0) return new Set()
	const below = await query.findDescendantsOfEach(
		functions.flatMap(function asFunctionRef(record) {
			return record.tagName === 'Function' ? [{ tagName: 'Function' as const, id: record.id }] : []
		}),
		{ collect: 'SclFileReference' },
	)
	const references = functions.flatMap((record, index) =>
		(below[index]?.SclFileReference ?? []).map((reference) => ({ record, reference })),
	)
	if (references.length === 0) return new Set()
	const ancestries = await query.any.findAncestorsOfEach(references.map((entry) => entry.reference))
	return new Set(
		references.flatMap((entry, index) => {
			const nearest = (ancestries[index] ?? []).find(
				(ancestor) => ancestor.tagName in PROVENANCE_ANCHOR_KIND_BY_TAG,
			)
			const uuid = readAttribute({ record: entry.record, name: 'uuid', defaults: 'none' })
			return nearest?.id === entry.record.id && uuid ? [uuid] : []
		}),
	)
}

/** The uuids of an element and of everything it holds. */
function uuidsOfSubtree(node: AnyTreeRecord): string[] {
	const uuid = readAttribute({ record: node, name: 'uuid', defaults: 'none' })
	return [...(uuid ? [uuid] : []), ...node.tree.flatMap(uuidsOfSubtree)]
}

/** The functions the `FunctionRef`s of a subtree name, by the uuid of the function. */
function namedFunctionUuids(node: AnyTreeRecord): string[] {
	return node.tree.flatMap((child): string[] => {
		const uuid =
			child.tagName === 'FunctionRef'
				? readAttribute({ record: child, name: 'functionUuid', defaults: 'none' })
				: ''
		return [...(uuid ? [uuid] : []), ...namedFunctionUuids(child)]
	})
}
