import { describeIedCommunication } from './place-ied-communication'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import {
	addDependency,
	addedNodes,
} from '@/v2019C1/extensions/lifecycle/engine/link-placement-dependencies'
import { boundIeds } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds'

import type {
	CarriedIedPlacementParams,
	ReadCarriedIedsParams,
	ReadScopeBoundIedsParams,
	LinkCarriedIedBindingsParams,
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
		description: params.description,
		sourceSubNetworks: params.sourceSubNetworks,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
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
	// the LNodes inside the scope root, in one read
	const { LNode: scopeLNodes = [] } = await query.findDescendants(scopeRef, { collect: ['LNode'] })
	const inScope = new Set(scopeLNodes.map((lnode) => lnode.id))
	return ieds.filter(function boundInsideScope(ied) {
		return [...ied.inside.implements, ...ied.inside.specifies].some(
			(lnode) => inScope.has(lnode.id) && !leftOut.has(lnode.id),
		)
	})
}

/**
 * What the groups of a substation template's first placement depend on among those of the IEDs it carries: a group
 * adding an LNode a carried IED implements, by any tie `boundIeds` reports (the logical node its `lnUuid` names, the one
 * its data's mapped uuid names, or its name path), depends on the IED's group, so the LNode never names a logical node
 * the project lacks. An LNode only specified on the IED (its specified naming) waits for nothing. Every group adding a
 * same LNode is linked. Nothing is read.
 */
export function linkCarriedIedBindings(params: LinkCarriedIedBindingsParams): void {
	const { carriedIeds } = params
	const iedGroups = new Map(
		params.iedGroups.flatMap((group) =>
			group.primary.tagName === 'IED' && group.primary.sourceRef?.id
				? [[group.primary.sourceRef.id, group] as const]
				: [],
		),
	)
	const added = params.placementGroups.flatMap((group) =>
		[...addedNodes(group)].flatMap((node) =>
			node.tagName === 'LNode' && node.sourceRef?.id ? [{ lnodeId: node.sourceRef.id, group }] : [],
		),
	)
	const adders = Map.groupBy(added, (entry) => entry.lnodeId)
	for (const carried of carriedIeds) {
		const iedGroup = iedGroups.get(carried.ied.id)
		if (!iedGroup) continue
		for (const lnode of carried.inside.implements) {
			for (const { group } of adders.get(lnode.id) ?? []) {
				if (group !== iedGroup) addDependency({ group, dependency: iedGroup })
			}
		}
	}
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
