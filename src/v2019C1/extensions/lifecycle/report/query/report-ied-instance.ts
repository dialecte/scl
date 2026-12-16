import { buildReportInstance } from './report-instance'
import { linkConnectionDependencies, reportUpdateConnections } from './report-update-connections'

import { toRef } from '@dialecte/core/helpers'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { groupChanges } from '@/v2019C1/extensions/lifecycle/engine/group'
import { projectFileUuidReader } from '@/v2019C1/extensions/lifecycle/engine/project-file-entries'
import { withCompanion } from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import { withConnectionSubscribers } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-subscribers'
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
		// the IED's entry for the project's own file is the project's
		projectFileUuid: params.projectFileUuid ?? projectFileUuidReader(query),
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
				description: params.description,
				sourceSubNetworks: params.sourceSubNetworks,
				anchor: params.anchor,
				matchKey,
				policy,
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
	// what a held connection gains names the control block it is for: a GSE or an SMV goes with its control block
	await linkConnectionDependencies({
		sourceQuery,
		iedRef,
		groups: built.groups,
		contributions: connections?.contributions ?? [],
	})
	// a changed address of a held GSE or SMV lists the IEDs subscribing its control block, read once for the report
	// (the IED's own file only: a template's instance compares no address value)
	const subscribed =
		policy.placementIdentity === 'keep'
			? {
					...built,
					groups: await withConnectionSubscribers(query, {
						sourceQuery,
						instanceId: instance.id,
						groups: built.groups,
						contributions: connections?.contributions ?? [],
					}),
				}
			: built
	// how the IED was found: a started-from IED's key pairings are told once, as one warning; a logical node the system
	// tool made gives way to the device file's of its key, renumbered in that node's group
	const found = correlation ? { ...subscribed, correlation } : subscribed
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
	const { instanceDiff, groups, added, contributions } = params
	const ridden = instanceDiff.groups.map(function withAddedConnections(group) {
		const own = added.filter(({ accessPoint }) => addsAccessPoint({ group, accessPoint }))
		return own.length === 0
			? group
			: { ...group, companions: [...group.companions, ...own.map(({ diff }) => diff.root)] }
	})
	const alone = added
		.filter(
			({ accessPoint }) =>
				!instanceDiff.groups.some((group) => addsAccessPoint({ group, accessPoint })),
		)
		.flatMap(({ diff }) => groupChanges(diff.root))
	// what the new version adds in a held connection is a group of its own, unscoped like the connection groups
	const contributed = contributions.flatMap((node) => groupChanges(node))
	return { ...instanceDiff, groups: [...ridden, ...groups, ...alone, ...contributed] }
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
