import { describeIedCommunication } from './place-ied-communication'

import { widen } from '@dialecte/core/helpers'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { boundIeds } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds'
import { collectSubtreeIds } from '@/v2019C1/hooks/before-delete'

import type {
	CarriedIedPlacementParams,
	ReadCarriedIedsParams,
	ReadScopeBoundIedsParams,
	WithCompanionParams,
} from './carried-ied-placement.types'
import type { Config } from '@/v2019C1/config'
import type { InstanceDiff } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { BoundIed } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds.types'
import type * as Core from '@dialecte/core'

/**
 * What placing an IED of a source file in the project for the first time adds, as a report lists it: every element of
 * the IED, and what its Communication part adds to the project's (its access points' `ConnectedAP`s, a subnetwork the
 * project lacks) as companions of the IED's group, as the apply writes them.
 */
export async function describeCarriedIedPlacement(
	query: Core.Query<Config>,
	params: CarriedIedPlacementParams,
): Promise<InstanceDiff> {
	const { sourceQuery, iedRef } = params
	const iedDiff = await diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: iedRef,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	// the IED's connections to the project's subnetworks, as the apply pours them, ride the IED's group
	const communication = await describeIedCommunication(query, {
		sourceQuery,
		iedRef,
		anchor: params.anchor,
		matchKey: params.matchKey,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	return withCompanion({ instanceDiff: iedDiff, iedRef, companion: communication })
}

/**
 * The IEDs of a substation template a placement carries: those `boundIeds` ties to an LNode the placement writes (an
 * LNode of a level above the scope, or one the placement leaves out, carries none), read on the template's `query`. In
 * document order.
 */
export async function readCarriedIeds(
	query: Core.Query<Config>,
	params: ReadCarriedIedsParams,
): Promise<BoundIed[]> {
	const { placedLNodeIds } = params
	const { ieds } = await boundIeds(query, { scopeRef: params.scopeRef })
	return ieds.filter(function boundToPlacedLNode(ied) {
		return [...ied.inside.implements, ...ied.inside.specifies].some((lnode) =>
			placedLNodeIds.has(lnode.id),
		)
	})
}

/**
 * The IEDs of a substation template bound to the scope's own LNodes: those `boundIeds` ties to an LNode inside the
 * scope root's subtree that the placement does not leave out (an LNode of a level above the scope not counted), read on
 * the template's `query`, whether the placement adds or changes that LNode. In document order.
 */
export async function readScopeBoundIeds(
	query: Core.Query<Config>,
	params: ReadScopeBoundIedsParams,
): Promise<BoundIed[]> {
	const { scopeRef, leftOut } = params
	const { ieds } = await boundIeds(query, { scopeRef })
	if (ieds.length === 0) return []
	const root = await query.getRecord(scopeRef)
	const inScope = root
		? await collectSubtreeIds(query, { records: [widen(root)] })
		: new Set<string>()
	return ieds.filter(function boundInsideScope(ied) {
		return [...ied.inside.implements, ...ied.inside.specifies].some(
			(lnode) => inScope.has(lnode.id) && !leftOut.has(lnode.id),
		)
	})
}

/**
 * The IED's diff with what its Communication adds folded into the IED's group, when it adds anything. As for the
 * other verbs' satellites, the report's `summary` counts the IED's own tree, not its companions.
 */
export function withCompanion(params: WithCompanionParams): InstanceDiff {
	const { instanceDiff, iedRef, companion } = params
	if (!companion) return instanceDiff
	// what the Communication part leaves out naming outside the placement is told of, whatever it adds
	const referencesNotPlaced = [
		...(instanceDiff.referencesNotPlaced ?? []),
		...(companion.referencesNotPlaced ?? []),
	]
	const told = referencesNotPlaced.length > 0 ? { referencesNotPlaced } : {}
	if (companion.summary.added === 0) return { ...instanceDiff, ...told }
	const groups = instanceDiff.groups.map(function withCommunication(group) {
		if (group.primary.sourceRef?.id !== iedRef.id) return group
		return { ...group, companions: [...group.companions, companion.root] }
	})
	return { ...instanceDiff, groups, ...told }
}
