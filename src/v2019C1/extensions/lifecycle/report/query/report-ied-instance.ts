import { buildReportInstance } from './report-instance'
import { reportUpdateConnections } from './report-update-connections'

import { toRef } from '@dialecte/core/helpers'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { groupChanges } from '@/v2019C1/extensions/lifecycle/engine/group'
import { withCompanion } from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import { readInstanceRedirects } from '@/v2019C1/extensions/lifecycle/layers/ied/instance-redirects'
import {
	readSystemRenumbering,
	withSystemRenumbering,
} from '@/v2019C1/extensions/lifecycle/layers/ied/renumber-system-elements'
import { startsFromNamedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'

import type {
	ReportedAddedConnection,
	ReportedIedInstance,
	ReportIedInstanceParams,
} from './report-ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionGroup,
	DiffNode,
	InstanceDiff,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * The report instance of the IED an update changes: its tree diffed with the source's (the root held when the update
 * starts from it), with what the source's Communication part adds for it as companions of the IED's group (not for a
 * fork's own Communication), and how the IED was found; with what the walk's key pass paired, which a fork's
 * Communication follows.
 */
export async function reportIedInstance(
	query: Core.Query<Config>,
	params: ReportIedInstanceParams,
): Promise<ReportedIedInstance> {
	const { sourceQuery, iedRef, instance, policy, correlation, removalBase, fileCommunications } =
		params
	const { matchKey, namesFollow } = policy
	const iedDiff = await diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: iedRef,
		instanceRootRef: instance,
		matchKey,
		namesFollow,
		removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
		// an IED the update starts from is the source IED's counterpart by decision
		pinnedRoot: startsFromNamedIed({ correlation }),
		guard: params.guard,
	})
	// a connection of an access point the IED holds is the project's, as its lineage or the walk's key pass pairs it: the
	// template's lands on it (read only when the IED's connections are described, not for a fork's own Communication)
	const redirectMappings = fileCommunications
		? []
		: await readInstanceRedirects(query, { instance, matchKey, keyPairings: iedDiff.keyPairings })
	const connections = fileCommunications
		? undefined
		: await reportUpdateConnections(query, {
				sourceQuery,
				iedRef,
				instance,
				anchor: params.anchor,
				matchKey,
				diffPolicy: params.diffPolicy,
				placeholderLineages: params.placeholderLineages,
				redirectMappings,
				connectionLandings: params.connectionLandings,
				leftOut: params.leftOut,
			})
	const instanceDiff = withCompanion({
		instanceDiff: iedDiff,
		iedRef,
		companion: connections?.companion,
	})
	const built = await buildReportInstance(query, {
		instanceDiff: withOwnGroups({
			instanceDiff,
			groups: connections?.ownGroups ?? [],
			added: connections?.added ?? [],
			contributions: connections?.contributions ?? [],
			iedRef,
		}),
		instance,
		sourceQuery,
		sourceRef: iedRef,
	})
	// how the IED was found: a started-from IED's key pairings are told once, as one warning; a logical node the system
	// tool made gives way to the device file's of its key, renumbered in that node's group
	const found = correlation ? { ...built, correlation } : built
	// given a base the walk adds what the base does not pair, so a logical node the project made gives way in either case
	const { keyPairings } = iedDiff
	if (!startsFromNamedIed({ correlation }) && removalBase.kind !== 'template-base')
		return { reportInstance: found, keyPairings, warnings: connections?.warnings }
	const renumberings = await readSystemRenumbering(query, {
		sourceQuery,
		iedRef,
		instanceRef: toRef(instance) as Scl.Ref<'IED'>,
		matchKey,
	})
	return {
		reportInstance: withSystemRenumbering({ reportInstance: found, renumberings }),
		keyPairings,
		warnings: connections?.warnings,
	}
}

/**
 * The IED's diff with the connections apart from its group: each connection of an access point the update adds rides the
 * group that adds that access point (a group of its own when none does), and the groups the connections make of their
 * own (see `reportUpdateConnections`) follow.
 */
function withOwnGroups(params: {
	instanceDiff: InstanceDiff
	groups: DecisionGroup[]
	added: ReportedAddedConnection[]
	contributions: DiffNode[]
	iedRef: Scl.Ref<'IED'>
}): InstanceDiff {
	const { instanceDiff, groups, added, contributions, iedRef } = params
	const ridden = instanceDiff.groups.map(function withAddedConnections(group) {
		const own = added.filter(({ accessPoint }) => addsAccessPoint({ group, accessPoint }))
		const ofTheIed =
			group.primary.sourceRef?.id === iedRef.id ? notListedYet({ group, contributions }) : []
		return own.length === 0 && ofTheIed.length === 0
			? group
			: {
					...group,
					companions: [...group.companions, ...own.map(({ diff }) => diff.root), ...ofTheIed],
				}
	})
	const alone = added
		.filter(
			({ accessPoint }) =>
				!instanceDiff.groups.some((group) => addsAccessPoint({ group, accessPoint })),
		)
		.flatMap(({ diff }) => groupChanges(diff.root))
	return { ...instanceDiff, groups: [...ridden, ...groups, ...alone] }
}

/** Whether a group adds the source access point: it is a node of the group's primary or companions. */
function addsAccessPoint(params: { group: DecisionGroup; accessPoint: string }): boolean {
	const { group, accessPoint } = params
	return [group.primary, ...group.companions].some(function holds(node: DiffNode): boolean {
		return (
			(node.tagName === 'AccessPoint' &&
				node.change === 'added' &&
				node.sourceRef?.id === accessPoint) ||
			node.children.some(holds)
		)
	})
}

/** The contributions whose added elements the group does not already list: one listing for each addition. */
function notListedYet(params: { group: DecisionGroup; contributions: DiffNode[] }): DiffNode[] {
	const { group, contributions } = params
	const listed = new Set(group.companions.flatMap(addedSourceIds))
	return contributions.filter((node) => !addedSourceIds(node).every((id) => listed.has(id)))
}

/** The source record ids of the added nodes of a tree. */
function addedSourceIds(node: DiffNode): string[] {
	const own = node.change === 'added' && node.sourceRef?.id ? [node.sourceRef.id] : []
	return [...own, ...node.children.flatMap(addedSourceIds)]
}
