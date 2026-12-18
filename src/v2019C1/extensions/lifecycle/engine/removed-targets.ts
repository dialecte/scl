import { isSupervisionLn } from './change-ownership'
import { classifyUnmatched } from './removal-base'

import { CROSS_CUTTING_SATELLITE_CONTAINERS } from '@/v2019C1/extensions/lifecycle/cross-cutting/applied-satellites.constants'
import { carriesOwnProvenance } from '@/v2019C1/extensions/lifecycle/instance/own-provenance'
import { APPLICATION_SATELLITE_LINKS } from '@/v2019C1/extensions/lifecycle/layers/application/satellites.constants'
import { FUNCTION_SATELLITE_CONTAINERS } from '@/v2019C1/extensions/lifecycle/layers/function/satellites.constants'
import { uuidsNamedBy } from '@/v2019C1/extensions/reference/query/find/named-targets'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	NamesRemovedTargetParams,
	ReadRemovedTargetsParams,
	RemovedTargets,
} from './removed-targets.types'
import type { AnyTreeRecord } from '@dialecte/core'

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

/** The tags of the satellites a reference of an instance names outward. */
function satelliteTargetTags(): readonly string[] {
	return [
		...APPLICATION_SATELLITE_LINKS.map((link) => link.targetTag),
		...FUNCTION_SATELLITE_CONTAINERS,
		...CROSS_CUTTING_SATELLITE_CONTAINERS,
	]
}

/**
 * A satellite the instance's references name, made from a template element the newer version's document no longer
 * holds, is retired by this update. What the document holds of each satellite tag is read once, whatever the number of
 * references; an element of the project's own (no lineage) is never retired.
 */
async function retiredSatellites(params: ReadRemovedTargetsParams): Promise<string[]> {
	const satelliteTags = satelliteTargetTags()
	const candidates = [...params.targetLineages].filter(([, carriers]) =>
		carriers.some((carrier) => carrier.lineage && satelliteTags.includes(carrier.tagName)),
	)
	if (candidates.length === 0) return []
	const tags = new Set(
		candidates.flatMap(([, carriers]) =>
			carriers
				.map((carrier) => carrier.tagName)
				.filter((tagName) => satelliteTags.includes(tagName)),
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
	return candidates
		.filter(([, carriers]) =>
			carriers.some(
				(carrier) =>
					satelliteTags.includes(carrier.tagName) &&
					carrier.lineage !== undefined &&
					!held.has(carrier.lineage),
			),
		)
		.map(([uuid]) => uuid)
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
	const own = await Promise.all(
		functions.map((record) => carriesOwnProvenance(params.targetQuery, record)),
	)
	const ownUuids = new Set(
		functions.flatMap((record, index) => {
			const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
			return own[index] && uuid ? [uuid] : []
		}),
	)
	return candidates.filter((functionUuid) => !ownUuids.has(functionUuid))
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
