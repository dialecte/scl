import { toRef } from '@dialecte/core/helpers'

import {
	findInstancesByTemplateUuid,
	isInScope,
	scopeWithin,
} from '@/v2019C1/extensions/lifecycle/instance'
import { findMappingPolicy } from '@/v2019C1/extensions/lifecycle/mapping'
import { isTopologyLevel, readAttribute } from '@/v2019C1/helpers'

import type {
	FindFrameInstancesParams,
	FrameInstance,
	KeepFramesInScopeParams,
} from './find-frame-instances.types'
import type { Scl } from '@/v2019C1/config'
import type { ScopeCache } from '@/v2019C1/extensions/lifecycle/instance'
import type { MappingReader } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * Find the levels of the project the instances of a template's unit sit on — where an earlier
 * placement put it. Nothing in the file records a placement, so it is read from what it wrote:
 *  - a level CREATED from the unit carries its lineage;
 *  - a level of the project the unit was MAPPED onto does not: it is the level of the unit's kind
 *    that contains an element created from what the unit holds of its own (a function, an
 *    application, equipment, a level below), and carries no lineage of another level of the unit
 *    (`unitLineages`: that one is the other level's instance, holding what moved out of this one).
 * A shared element the unit holds is no evidence: it may have landed anywhere in the project.
 */
export async function findFrameInstances(
	reader: MappingReader,
	params: FindFrameInstancesParams,
): Promise<FrameInstance[]> {
	const { sourceQuery, scopeRef, within, leftOut } = params
	const matchKey = params.matchKey ?? 'templateUuid'

	const sourceUuid = await sourceQuery.any.getAttribute(scopeRef, { name: 'uuid' })
	const everyCreated = await findInstancesByTemplateUuid(reader, {
		tagName: scopeRef.tagName,
		sourceUuid,
		matchKey,
	})
	// one membership memo for the run: each ancestor is read once
	const cache: ScopeCache = new Map()
	const created: AnyTrackedRecord[] = []
	for (const instance of everyCreated) {
		if (await isWithin(reader, { level: instance, within, cache })) created.push(instance)
	}
	const frameInstances: FrameInstance[] = created.map((instance) => ({
		instance,
		projectOwned: false,
	}))
	const knownIds = new Set(created.map((instance) => instance.id))

	const sourceTree = await sourceQuery.any.getTree(scopeRef)
	if (!sourceTree) return frameInstances

	const heldElements: AnyTreeRecord[] = []
	await collectHeldElements(sourceQuery, { node: sourceTree, heldElements, leftOut })

	for (const heldElement of heldElements) {
		const heldUuid = await sourceQuery.any.getAttribute(heldElement, { name: 'uuid' })
		const placedElements = await findInstancesByTemplateUuid(reader, {
			tagName: heldElement.tagName as Scl.ElementsOf,
			sourceUuid: heldUuid,
			matchKey,
		})
		for (const placedElement of placedElements) {
			const placedRef = toRef(placedElement) as Scl.Ref<Scl.ElementsOf>
			const ancestors = await reader.findAncestors(placedRef, { stopAtTagName: 'Substation' })
			const level = ancestors.find((ancestor) => ancestor.tagName === scopeRef.tagName)
			if (!level || knownIds.has(level.id)) continue
			// a level created from another level of the unit is that level's instance: what it holds may have moved
			const lineage = readAttribute({ record: level, name: matchKey, defaults: 'none' })
			if (lineage && lineage !== sourceUuid && params.unitLineages?.has(lineage)) continue
			if (!(await isWithin(reader, { level, within, cache }))) continue
			knownIds.add(level.id)
			frameInstances.push({ instance: level, projectOwned: true })
		}
	}
	return frameInstances
}

/** Whether a level sits below `within` (or is it): any level does when no scope is given. */
async function isWithin(
	reader: MappingReader,
	params: {
		level: AnyTrackedRecord
		within: FindFrameInstancesParams['within']
		cache: ScopeCache
	},
): Promise<boolean> {
	const { level, within, cache } = params
	if (!within) return true
	return isInScope(reader, {
		scope: scopeWithin({ roots: [within] }),
		record: level,
		cache,
	})
}

/** The frame instances the scope reaches: a frame above the scope's roots is out of it (C1). */
export async function keepFramesInScope(
	reader: MappingReader,
	params: KeepFramesInScopeParams,
): Promise<FrameInstance[]> {
	const { frames, scope, scopeCache } = params
	if (scope.kind === 'whole') return [...frames]
	const kept: FrameInstance[] = []
	for (const frame of frames) {
		const record = frame.instance
		if (await isInScope(reader, { scope, record, cache: scopeCache })) kept.push(frame)
	}
	return kept
}

/**
 * The identified elements a level holds of its own, each taken at its top (what it holds in turn
 * says nothing more), the shared elements left out. A structural level without identity is walked
 * through: what it holds is held by the level above it too.
 */
async function collectHeldElements(
	sourceQuery: FindFrameInstancesParams['sourceQuery'],
	params: { node: AnyTreeRecord; heldElements: AnyTreeRecord[]; leftOut?: ReadonlySet<string> },
): Promise<void> {
	const { node, heldElements, leftOut } = params

	for (const child of node.tree) {
		if (findMappingPolicy(child.tagName) || leftOut?.has(child.id)) continue
		const uuid = await sourceQuery.any.getAttribute(child, { name: 'uuid' })
		if (uuid) {
			heldElements.push(child)
			if (!isTopologyLevel(child.tagName)) continue
		}
		await collectHeldElements(sourceQuery, { node: child, heldElements, leftOut })
	}
}
