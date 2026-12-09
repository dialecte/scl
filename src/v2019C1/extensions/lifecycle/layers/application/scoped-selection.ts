import { resolveComposedFunctions } from './resolve-composed-functions'
import { COMPOSING_REFERENCE_TAG, COMPOSING_REFERENCE_UUID } from './variant-selection.constants'

import { toRef } from '@dialecte/core/helpers'

import { isInScope } from '@/v2019C1/extensions/lifecycle/instance'
import { readAttribute } from '@/v2019C1/helpers'

import type { ResolveScopedSelectionsParams, ScopedSelection } from './scoped-selection.types'
import type { VariantSelection } from './variant-selection.types'
import type { Config } from '@/v2019C1/config'
import type { ReferenceOutsideScope } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * For each instance of an application, what it leaves out of its template under the scope of the update: the
 * selection of its variants, and, when the update is scoped to a level, the functions the template gained whose new
 * level lies outside it, with the references composing them. Neither is written, whoever writes or reports (a
 * function placed outside the scope would be written outside it; the reference alone would name nothing). An
 * application as target composes all: nothing is left out.
 */
export async function resolveScopedSelections(
	reader: Core.Query<Config>,
	params: ResolveScopedSelectionsParams,
): Promise<Map<string, ScopedSelection>> {
	const { sourceQuery, applicationRef, applicationInstances, selections, scope } = params
	const scoped = new Map<string, ScopedSelection>()
	for (const instance of applicationInstances) {
		const selection = selections.get(instance.id)
		if (selection) scoped.set(instance.id, { selection, referencesNotPlaced: [] })
	}
	if (scope.kind !== 'within' || applicationInstances.length === 0) return scoped

	const composedFunctions = await resolveComposedFunctions(reader, {
		sourceQuery,
		applicationRef,
		applicationInstances: [...applicationInstances, ...(params.readOnlyInstances ?? [])],
		anchor: params.anchor,
		matchKey: params.matchKey,
		decisionMappings: params.decisionMappings,
	})
	// the functions gained for each instance whose level lies outside the scope, by the uuid composing them
	const outside = new Map<string, { ids: Set<string>; uuids: Set<string> }>()
	for (const { child, standings } of composedFunctions) {
		for (const [instanceId, standing] of standings) {
			const current = scoped.get(instanceId)
			if (!current || standing.kind !== 'placed' || current.selection.leftOut.has(child.ref.id))
				continue
			// dialecte-allow query-in-loop: one read per gained function, the level it would land on
			const level = await reader.any.getRecord(standing.level)
			if (!level || (await isInScope(reader, { scope, record: level, cache: params.scopeCache })))
				continue
			const held = outside.get(instanceId) ?? { ids: new Set<string>(), uuids: new Set<string>() }
			held.ids.add(child.ref.id)
			if (child.lineage) held.uuids.add(child.lineage)
			outside.set(instanceId, held)
		}
	}
	if (outside.size === 0) return scoped

	const applicationTree = await sourceQuery.any.getTree(applicationRef)
	for (const [instanceId, { ids, uuids }] of outside) {
		const references = applicationTree
			? findComposingReferences({ node: applicationTree, uuids })
			: []
		for (const reference of references) ids.add(reference.id)
		const current = scoped.get(instanceId)
		if (!current) continue
		scoped.set(instanceId, {
			selection: leaveOut({ selection: current.selection, ids }),
			referencesNotPlaced: references.map(toReferenceNotPlaced),
		})
	}
	return scoped
}

/** The references of the application composing a function by its uuid. */
function findComposingReferences(params: {
	node: AnyTreeRecord
	uuids: ReadonlySet<string>
}): AnyTreeRecord[] {
	const { node, uuids } = params
	const own =
		node.tagName === COMPOSING_REFERENCE_TAG &&
		uuids.has(readAttribute({ record: node, name: COMPOSING_REFERENCE_UUID, defaults: 'none' }))
			? [node]
			: []
	return [...own, ...node.tree.flatMap((child) => findComposingReferences({ node: child, uuids }))]
}

/** A composing reference as the reference the report tells of: the attribute naming the function, and its path. */
function toReferenceNotPlaced(reference: AnyTreeRecord): ReferenceOutsideScope {
	const path = readAttribute({ record: reference, name: 'function', defaults: 'none' })
	return {
		reference: toRef(reference) as ReferenceOutsideScope['reference'],
		attribute: COMPOSING_REFERENCE_UUID,
		...(path ? { path } : {}),
	}
}

/** The selection with more elements left out, each with what it holds. */
function leaveOut(params: {
	selection: VariantSelection
	ids: ReadonlySet<string>
}): VariantSelection {
	const { selection, ids } = params
	return {
		...selection,
		leftOut: new Set([...selection.leftOut, ...ids]),
		within: new Set([...selection.within, ...ids]),
	}
}
