import { classifyUpdateConnections } from './connection-landings'

import { readAttributes } from '@/v2019C1/helpers'

import type {
	ProjectConnection,
	ProjectSubNetwork,
	ReadUpdateConnectionsParams,
	SourceSubNetwork,
	UpdateConnectionKind,
	UpdateSourceConnection,
} from './connection-landings.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * What the update does with each connection of the IED in the new version of its file (see
 * `classifyUpdateConnections`), by record id. One read of the
 * project's connections, subnetworks and access points, and of the new version's.
 */
export async function readUpdateConnections(
	tx: Core.Query<Config>,
	params: ReadUpdateConnectionsParams & {
		sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	},
): Promise<ReadonlyMap<string, UpdateConnectionKind>> {
	const { sourceQuery, sourceIedRef, instanceRef, redirectMappings, matchKey, description } = params
	const { name: iedName } = await tx.getAttributes(instanceRef)
	const projectAccessPoints = (await tx.getRecordsByTagName('AccessPoint'))
		.filter((record) => record.parent?.id === instanceRef.id)
		.map((record) => {
			const { name, uuid } = readAttributes({ record })
			return { id: record.id, name, uuid }
		})
	function accessPointOf(named: { apName: string; apUuid?: string }): string | undefined {
		return (
			projectAccessPoints.find((held) => named.apUuid && held.uuid === named.apUuid) ??
			projectAccessPoints.find((held) => held.name === named.apName)
		)?.id
	}
	const projectNetworks = await tx.getRecordsByTagName('SubNetwork')
	const projectConnections: ProjectConnection[] = (await tx.getRecordsByTagName('ConnectedAP'))
		.filter((record) => readAttributes({ record }).iedName === iedName)
		.map((record) => ({
			id: record.id,
			accessPoint: accessPointOf(connectionNames(record)),
			network: record.parent?.id ?? '',
		}))
	const sourceAccessPoints = (await sourceQuery.getRecordsByTagName('AccessPoint'))
		.filter((record) => record.parent?.id === sourceIedRef.id)
		.map((record) => readAttributes({ record }))
	const redirects = new Map(
		redirectMappings.map((mapping) => [mapping.sourceUuid, mapping.target.id]),
	)
	const records = await sourceQuery.getRecordsByTagName('ConnectedAP')
	const sourceConnections = new Map<string, UpdateSourceConnection>(
		records
			.filter((record) => description.connections.has(record.id))
			.map(function describeSourceConnection(record) {
				const { apName } = connectionNames(record)
				const uuid = sourceAccessPoints.find((held) => held.name === apName)?.uuid
				const redirected = uuid ? redirects.get(uuid) : undefined
				return [
					record.id,
					{
						accessPoint: redirected ?? accessPointOf({ apName }),
						network: record.parent?.id ?? '',
					},
				]
			}),
	)
	const projectSubNetworks: ProjectSubNetwork[] = projectNetworks.map(
		function describeNetwork(record) {
			const attributes = readAttributes({ record })
			return {
				ref: { tagName: 'SubNetwork', id: record.id },
				name: attributes.name,
				type: attributes.type || undefined,
				lineage: attributes[matchKey] || undefined,
			}
		},
	)
	return classifyUpdateConnections({
		sourceConnections,
		projectConnections,
		sourceSubNetworks: params.sourceSubNetworks,
		projectSubNetworks,
	})
}

/** The access point a connection names: by name, and by uuid when it gives one. */
function connectionNames(record: Scl.TrackedRecord<'ConnectedAP'>): {
	apName: string
	apUuid?: string
} {
	const { apName, apUuid } = readAttributes({ record })
	return { apName, apUuid: apUuid || undefined }
}
