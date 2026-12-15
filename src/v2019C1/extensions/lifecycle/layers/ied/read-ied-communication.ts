import { toRef } from '@dialecte/core/helpers'

import { ACCESS_POINT_TAG } from '@/v2019C1/constants/element-tags.constants'
import { isNativeRecord } from '@/v2019C1/extensions/reference/query/find/is-native-record'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	CommunicationOfIed,
	DescribeCommunicationParams,
	IedCommunicationDescription,
	ReadIedCommunicationsParams,
} from './read-ied-communication.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** Discover the Communication slice by the complete IED/access-point name pair; vendor elements sharing those names stay opaque. */
export async function readIedCommunication(
	query: Core.Query<Config>,
	params: CommunicationOfIed,
): Promise<IedCommunicationDescription> {
	const [description] = await readIedCommunications(query, { ieds: [params] })
	return description
}

/**
 * {@link readIedCommunication} for several IEDs of one file: the file's Communication, subnetworks and connections read
 * once, the IEDs' access points in one read.
 */
export async function readIedCommunications(
	query: Core.Query<Config>,
	params: ReadIedCommunicationsParams,
): Promise<IedCommunicationDescription[]> {
	const { ieds } = params
	const below = await query.findDescendantsOfEach(
		ieds.map(({ iedRef }) => iedRef),
		{ collect: [ACCESS_POINT_TAG] },
	)
	const allCommunications = await query.getRecordsByTagName('Communication')
	const communications = allCommunications.filter(isNativeRecord)
	const communicationIds = new Set(communications.map(({ id }) => id))
	const allNetworks = await query.getRecordsByTagName('SubNetwork')
	const networks = allNetworks.filter(
		(network) =>
			isNativeRecord(network) && network.parent && communicationIds.has(network.parent.id),
	)
	const networkIds = new Set(networks.map(({ id }) => id))
	const allConnections = await query.getRecordsByTagName('ConnectedAP')
	const connections = allConnections.filter(
		(connection) =>
			isNativeRecord(connection) && connection.parent && networkIds.has(connection.parent.id),
	)
	return ieds.map(function describeIed({ iedRef, iedName }, at) {
		const accessPoints = (below[at]?.AccessPoint ?? []).filter(
			(accessPoint) => accessPoint.parent?.id === iedRef.id,
		)
		return describeCommunication({ accessPoints, iedName, communications, networks, connections })
	})
}

/** One IED's slice of the file's Communication, from what was read once. Pure. */
function describeCommunication(params: DescribeCommunicationParams): IedCommunicationDescription {
	const { accessPoints, iedName, communications, networks, connections } = params
	const accessPointAttributes = accessPoints.map((record) => readAttributes({ record }))
	const names = new Set(accessPointAttributes.map(({ name }) => name))
	const scope = new Set(accessPointAttributes.flatMap(({ uuid }) => (uuid ? [uuid] : [])))

	const connectedNetworks = new Set<string>()
	const leaveOut = new Set<string>()
	const ownConnections = new Set<string>()
	const connectionNetworks = new Map<string, string>()
	for (const connection of connections) {
		const attributes = readAttributes({ record: connection })
		if (attributes.iedName === iedName && names.has(attributes.apName)) {
			ownConnections.add(connection.id)
			if (connection.parent) {
				connectedNetworks.add(connection.parent.id)
				connectionNetworks.set(connection.id, connection.parent.id)
			}
		} else {
			leaveOut.add(connection.id)
		}
	}
	const connectedCommunications = new Set<string>()
	for (const network of networks) {
		if (!connectedNetworks.has(network.id)) leaveOut.add(network.id)
		else if (network.parent) connectedCommunications.add(network.parent.id)
	}
	const satelliteRefs = communications
		.filter((communication) => connectedCommunications.has(communication.id))
		.map((communication) => toRef(communication))
	return { satelliteRefs, scope, leaveOut, connections: ownConnections, connectionNetworks }
}
