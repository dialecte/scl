import { findFrameInstances, keepFramesInScope } from './find-frame-instances'

import {
	collectComposedFunctionUuids,
	findInstancesByTemplateUuid,
	findScopeRoots,
	isInScope,
	scopeWithin,
} from '@/v2019C1/extensions/lifecycle/instance'
import { readAttribute } from '@/v2019C1/helpers'

import type { FrameInstance } from './find-frame-instances.types'
import type {
	HoldsScopeRootParams,
	ResolveSsdEvidenceParams,
	SsdEvidence,
} from './resolve-ssd-evidence.types'
import type { Config } from '@/v2019C1/config'
import type { ScopeRoot } from '@/v2019C1/extensions/lifecycle/instance/template-scope.types'
import type * as Core from '@dialecte/core'

/**
 * What the project holds of an ssd scope's instances, inside the scope: a level an earlier placement put the scope on
 * (a level carrying its lineage, or one of the project the unit was mapped onto), or an instance of any primary of
 * the scope. Evidence elsewhere in the document never counts. With none in the scope, reconciling the scope is a first
 * placement, whatever operation was asked for — a scope holding no primary (levels and equipment only) is found by its
 * level. A caller whose scenario matches no instance never asks.
 */
export async function resolveSsdEvidence(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: ResolveSsdEvidenceParams,
): Promise<SsdEvidence> {
	const { sourceQuery, scopeRef, applicationRefs, standaloneFunctions, matchKey, leftOut } = params
	const { scope, scopeCache, scopedMiss } = params

	const found = await findFrameInstances(reader, { sourceQuery, scopeRef, matchKey, leftOut })
	const frames = await keepFramesInScope(reader, {
		frames: found,
		scope: scope.frames,
		scopeCache,
	})
	// the frames left above the scope that hold its start: what a start below the frame leaves out
	const above = await framesAbove(reader, {
		frames: found,
		kept: frames,
		scope: scope.frames,
		scopeCache,
	})
	if (frames.length > 0) return { frames, firstPlacement: false, above }
	// a frame holding the target is evidence that this is no first placement for a scenario that places on a miss (a fork
	// keeps the uuids: a second frame would carry the same ones), though a frame above the scope is never reconciled
	// (C1); a template update names no such frame as an instance of its target: it is refused
	if (
		scopedMiss === 'place' &&
		(await holdsScopeRoot(reader, { frames: found, scope: scope.frames, scopeCache }))
	)
		return { frames, firstPlacement: false, above }

	const primaryRefs = [...applicationRefs, ...standaloneFunctions]
	const sourcePrimaries = await sourceQuery.getRecords(primaryRefs)
	const lineages: { tagName: 'Application' | 'Function'; uuid: string }[] = []
	for (const [position, primaryRef] of primaryRefs.entries()) {
		const sourcePrimary = sourcePrimaries[position]
		const uuid = sourcePrimary
			? readAttribute({ record: sourcePrimary, name: 'uuid', defaults: 'none' })
			: undefined
		if (uuid) lineages.push({ tagName: primaryRef.tagName, uuid })
	}
	// a function an application composes is an instance of the scope too: the application may sit above the target
	for (const applicationRef of applicationRefs) {
		for (const uuid of await collectComposedFunctionUuids(sourceQuery, applicationRef))
			lineages.push({ tagName: 'Function', uuid })
	}
	for (const { tagName, uuid } of lineages) {
		const instances = await findInstancesByTemplateUuid(reader, {
			tagName,
			sourceUuid: uuid,
			matchKey,
		})
		// one instance in the scope is evidence enough
		for (const instance of instances) {
			if (await isInScope(reader, { scope: scope.primaries, record: instance, cache: scopeCache }))
				return { frames, firstPlacement: false, above }
		}
	}
	return { frames, firstPlacement: true, above }
}

/** The frame instances found that are not kept and hold a root of the scope (the root itself not counting). */
async function framesAbove(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: HoldsScopeRootParams & { kept: readonly FrameInstance[] },
): Promise<FrameInstance[]> {
	const { frames, kept, scope, scopeCache } = params
	if (scope.kind === 'whole' || frames.length === 0) return []
	const keptIds = new Set(kept.map((frame) => frame.instance.id))
	const candidates = frames.filter((frame) => !keptIds.has(frame.instance.id))
	if (candidates.length === 0) return []
	const roots =
		scope.kind === 'within'
			? await findScopeRoots(reader, { scope })
			: await reader.any.getRecords([scope.root])
	const above: FrameInstance[] = []
	for (const frame of candidates) {
		for (const root of roots) {
			if (!root) continue
			const held = await isInScope(reader, {
				scope: scopeWithin({ roots: [frame.instance as ScopeRoot] }),
				record: root,
				cache: scopeCache,
			})
			if (held) {
				above.push(frame)
				break
			}
		}
	}
	return above
}

/** Whether one of the frame instances found holds a root of the scope, the root itself counting. */
async function holdsScopeRoot(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: HoldsScopeRootParams,
): Promise<boolean> {
	const { frames, scope, scopeCache } = params
	if (scope.kind !== 'within' || frames.length === 0) return false
	for (const root of await findScopeRoots(reader, { scope })) {
		for (const frame of frames) {
			const held = await isInScope(reader, {
				scope: scopeWithin({ roots: [frame.instance as ScopeRoot] }),
				record: root,
				cache: scopeCache,
			})
			if (held) return true
		}
	}
	return false
}
