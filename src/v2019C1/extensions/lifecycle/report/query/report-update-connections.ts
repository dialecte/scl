import { toRef } from '@dialecte/core/helpers'

import { describeContribution } from '@/v2019C1/extensions/lifecycle/engine/contribute'
import { groupChanges } from '@/v2019C1/extensions/lifecycle/engine/group'
import { indexRedirectedSourceUuids } from '@/v2019C1/extensions/lifecycle/engine/reference-match'
import {
	describeIedCommunication,
	readCommunicationOf,
	readSourceSubNetworks,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { CONTRIBUTED_CHILDREN } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication.constants'
import { readUpdateConnections } from '@/v2019C1/extensions/lifecycle/layers/ied/read-update-connections'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	ReportedAddedConnection,
	ReportedUpdateConnections,
	ReportUpdateConnectionsParams,
	SharedReads,
} from './report-ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	DiffNode,
	InstanceDiff,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { RedirectedSourceUuids } from '@/v2019C1/extensions/lifecycle/engine/reference-match.types'
import type { IedCommunicationDescription } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication.types'
import type * as Core from '@dialecte/core'

/**
 * What the update of an IED reports of its connections in the new version of its file (see `classifyUpdateConnections`):
 * those of an access point the IED gains ride the IED's group (`companion`); those of an access point it holds that no
 * connection of its own matches are each a group of their own, accepted by default, unless the consumer left them out;
 * a connection the project already holds takes what the new version adds in it, and a landing or a left-out naming it
 * is told ignored.
 */
export async function reportUpdateConnections(
	query: Core.Query<Config>,
	params: ReportUpdateConnectionsParams,
): Promise<ReportedUpdateConnections> {
	const { sourceQuery, iedRef, instance, connectionLandings, leftOut = new Set<string>() } = params
	const description = await readCommunicationOf(sourceQuery, { iedRef })
	const [communication] = description.satelliteRefs
	const sourceSubNetworks = communication
		? await readSourceSubNetworks(sourceQuery, { communication })
		: new Map()
	const kinds = await readUpdateConnections(query, {
		sourceQuery,
		sourceIedRef: iedRef,
		instanceRef: toRef(instance) as Scl.Ref<'IED'>,
		iedName: readAttribute({ record: instance, name: 'name' }) ?? '',
		redirectMappings: params.redirectMappings,
		matchKey: params.matchKey,
		description,
		sourceSubNetworks,
	})
	// read once, whatever the number of times the connections are described below
	let indexed: Promise<RedirectedSourceUuids> | undefined
	const shared: SharedReads = {
		...params,
		description,
		sourceSubNetworks,
		redirectedSourceUuids: function indexOnce() {
			indexed ??= indexRedirectedSourceUuids(query, params.redirectMappings)
			return indexed
		},
	}
	const unconnected = [...kinds].filter(([, { kind }]) => kind === 'unconnected').map(([id]) => id)
	const connectedIds = [...kinds].filter(([, { kind }]) => kind === 'connected').map(([id]) => id)
	const addedIds = [...kinds].filter(([, { kind }]) => kind === 'added').map(([id]) => id)
	const companion = await describeHiding(query, {
		params: shared,
		hidden: new Set([...leftOut, ...unconnected, ...addedIds, ...connectedIds]),
	})
	const ownGroups = []
	for (const id of unconnected.filter((connection) => !leftOut.has(connection))) {
		const others = [...description.connections].filter((connection) => connection !== id)
		const alone = await describeHiding(query, {
			params: shared,
			hidden: new Set([...leftOut, ...others]),
		})
		if (alone && alone.summary.added > 0) ownGroups.push(...groupChanges(alone.root))
	}
	const accessPoints = await readAccessPointsOfConnections(sourceQuery, { iedRef, ids: addedIds })
	const added: ReportedAddedConnection[] = []
	for (const id of addedIds.filter((connection) => !leftOut.has(connection))) {
		const others = [...description.connections].filter((connection) => connection !== id)
		const alone = await describeHiding(query, {
			params: shared,
			hidden: new Set([...leftOut, ...others]),
		})
		const accessPoint = accessPoints.get(id)
		if (alone && alone.summary.added > 0 && accessPoint) added.push({ accessPoint, diff: alone })
	}
	const contributions: DiffNode[] = []
	for (const [id, kind] of kinds) {
		if (kind.kind !== 'connected') continue
		const node = await describeConnectedContribution(query, {
			params: shared,
			description,
			source: { tagName: 'ConnectedAP', id },
			target: { tagName: 'ConnectedAP', id: kind.project },
		})
		if (node) contributions.push(node)
	}
	const warnings = [...kinds].flatMap(function ignoredOf([id, kind]): ReportWarning[] {
		if (kind.kind !== 'connected') return []
		const options: Array<'landing' | 'left-out'> = [
			...(connectionLandings?.has(id) ? (['landing'] as const) : []),
			...(leftOut.has(id) ? (['left-out'] as const) : []),
		]
		return options.map(function ignoredOption(option): ReportWarning {
			return {
				code: 'connection-landing-ignored',
				connection: { tagName: 'ConnectedAP', id: kind.project },
				source: { tagName: 'ConnectedAP', id },
				option,
				reason: 'already-connected',
			}
		})
	})
	return { companion, ownGroups, added, contributions, warnings }
}

/** What the update's Communication adds for the IED, `hidden` connections (source record ids) not listed. */
function describeHiding(
	query: Core.Query<Config>,
	params: { params: SharedReads; hidden: ReadonlySet<string> },
): Promise<InstanceDiff | undefined> {
	const { params: asked, hidden } = params
	return describeIedCommunication(query, {
		sourceQuery: asked.sourceQuery,
		iedRef: asked.iedRef,
		anchor: asked.anchor,
		matchKey: asked.matchKey,
		diffPolicy: asked.diffPolicy,
		placeholderLineages: asked.placeholderLineages,
		redirectMappings: asked.redirectMappings,
		redirectedSourceUuids: asked.redirectedSourceUuids,
		description: asked.description,
		sourceSubNetworks: asked.sourceSubNetworks,
		connectionLandings: asked.connectionLandings,
		leftOut: hidden,
	})
}

/** The record id of the source access point each of the connections connects. */
async function readAccessPointsOfConnections(
	sourceQuery: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'>; ids: readonly string[] },
): Promise<Map<string, string>> {
	if (params.ids.length === 0) return new Map()
	const accessPoints = (await sourceQuery.getRecordsByTagName('AccessPoint')).filter(
		(record) => record.parent?.id === params.iedRef.id,
	)
	const idByName = new Map(
		accessPoints.map((record) => [readAttribute({ record, name: 'name' }), record.id]),
	)
	const wanted = new Set(params.ids)
	const connections = (await sourceQuery.getRecordsByTagName('ConnectedAP')).filter((record) =>
		wanted.has(record.id),
	)
	return new Map(
		connections.flatMap((record) => {
			const accessPoint = idByName.get(readAttribute({ record, name: 'apName' }))
			return accessPoint ? [[record.id, accessPoint] as const] : []
		}),
	)
}

/**
 * What the new version adds in a connection the project already holds, listed where it is written: the project's
 * `Communication`, its subnetwork and the connection, unchanged, with what the connection gains.
 */
async function describeConnectedContribution(
	query: Core.Query<Config>,
	params: {
		params: SharedReads
		description: IedCommunicationDescription
		source: Scl.Ref<'ConnectedAP'>
		target: Scl.Ref<'ConnectedAP'>
	},
): Promise<DiffNode | undefined> {
	const { params: asked, description, source, target } = params
	const redirectedSourceUuids = await asked.redirectedSourceUuids()
	const pair = await describeContribution(query, {
		sourceQuery: asked.sourceQuery,
		source,
		target,
		scope: description.scope,
		matchKey: asked.matchKey,
		contributedChildren: CONTRIBUTED_CHILDREN,
		placeholderLineages: asked.placeholderLineages,
		redirectMappings: asked.redirectMappings,
		redirectedSourceUuids,
		landsRoot: false,
	})
	if (pair.summary.added === 0) return undefined
	const connection = await query.getRecord(target)
	const network = connection?.parent ? await query.getRecord(connection.parent) : undefined
	if (!network?.parent) return undefined
	const subNetwork: DiffNode = {
		change: 'unchanged',
		tagName: 'SubNetwork',
		instanceRef: toRef(network),
		children: [pair.root],
	}
	return {
		change: 'unchanged',
		tagName: 'Communication',
		instanceRef: network.parent,
		children: [subNetwork],
	}
}
