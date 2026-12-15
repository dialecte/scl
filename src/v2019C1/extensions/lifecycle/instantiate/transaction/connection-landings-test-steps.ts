import { expect } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'

import type { LandingChoice } from './connection-landings-test-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** The project's `SubNetwork` refs, by name. */
export async function projectSubNetworks(params: {
	targetQuery: Core.Query<Config>
}): Promise<Map<string, Scl.Ref<'SubNetwork'>>> {
	const records = await params.targetQuery.getRecordsByTagName('SubNetwork')
	return new Map(
		records.map((record) => [
			readAttribute({ record, name: 'name' }) ?? '',
			{ tagName: 'SubNetwork', id: record.id } as const,
		]),
	)
}

/**
 * The options a case gives, as the verbs take them: the landings keyed by the record id of the source connection of an
 * access point (by its name), a project subnetwork by its ref, the left-out as a set of those ids.
 */
export async function landingOptions(params: {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	landings: Record<string, LandingChoice>
	leftOut: string[]
}) {
	const { sourceQuery, targetQuery, landings, leftOut } = params
	const connections = await sourceQuery.getRecordsByTagName('ConnectedAP')
	const idOf = connectionIdOf.bind(undefined, connections)
	const subNetworks = await projectSubNetworks({ targetQuery })
	return {
		connectionLandings: new Map(
			Object.entries(landings).map(([apName, choice]) => [
				idOf(apName),
				'create' in choice
					? choice
					: {
							existing:
								subNetworks.get(choice.existing.name) ??
								expect.fail(`the project holds no ${choice.existing.name}`),
						},
			]),
		),
		leftOut: new Set(leftOut.map(idOf)),
	}
}

/** The record id of the source connection of an access point. */
function connectionIdOf(
	connections: readonly Scl.TrackedRecord<'ConnectedAP'>[],
	apName: string,
): string {
	return (
		connections.find((record) => readAttribute({ record, name: 'apName' }) === apName)?.id ??
		expect.fail(`the source holds no connection of ${apName}`)
	)
}

/**
 * What the report's Communication companions list: each one, then one entry per subnetwork with its name (the project's
 * when it holds it, else the source's), its change and how many of its connections are added.
 */
export async function communicationListed(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	/** The project the report was made for: a subnetwork it holds is named there, one the report adds in the source. */
	targetQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery, targetQuery } = params
	const communications = report.instances
		.flatMap((instance) => instance.groups)
		.flatMap((group) => group.companions)
		.filter((node) => node.tagName === 'Communication')
	const subNetworkRecords = await sourceQuery.getRecordsByTagName('SubNetwork')
	const projectRecords = await targetQuery.getRecordsByTagName('SubNetwork')
	const names = new Map(
		[...subNetworkRecords, ...projectRecords].map((record) => [
			record.id,
			readAttribute({ record, name: 'name' }),
		]),
	)
	const listed = communications.map(function listCommunication(communication) {
		const subNetworks = communication.children
			.filter((child) => child.tagName === 'SubNetwork')
			.map(function listSubNetwork(subNetwork: DiffNode): string {
				const name = names.get(subNetwork.instanceRef?.id ?? subNetwork.sourceRef?.id ?? '')
				if (!name) return expect.fail('neither document holds this subnetwork')
				const added = subNetwork.children.filter(
					(child) => child.tagName === 'ConnectedAP' && child.change === 'added',
				).length
				const changes = (subNetwork.attributeChanges ?? []).map(
					(change) => ` ${change.name} ${change.before} → ${change.after}`,
				)
				const settings = subNetwork.children.filter((child) => child.tagName !== 'ConnectedAP')
				return `${name} ${subNetwork.change}: ${added} connections added${changes.join(',')}${settings.length ? ' with settings' : ''}`
			})
		return ['Communication', ...subNetworks]
	})
	return listed.flat()
}
