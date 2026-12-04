import { ADDRESS_TAG_BY_CONTROL_BLOCK } from '../constants/subscribe.constants'

import { readAttribute } from '@/v2019C1/helpers'

import type { ApRefChoice, ChooseApRefParams } from './choose-ap-ref.types'
import type { ConnectedApNode } from './read-connected-aps.types'

/**
 * The access point of the subscriber a registration on a control block names: the first access point of the subscriber
 * connected to the subnetwork the publisher's own connection is on. The publisher's connection is the one holding the
 * `GSE` / `SMV` of the control block, for a report the one of the access point serving it. Not settled (the candidates:
 * the access points the subscriber is connected by, else all it has) when the publisher's connection is not found or the
 * subscriber has none on that subnetwork.
 */
// dialecte-allow shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
export function chooseApRef(params: ChooseApRefParams): ApRefChoice {
	const { controlBlock, publisher, subscriber, subscriberAccessPoints, connections } = params
	const own = connections.filter(
		(connection) =>
			connection.iedName === subscriber && subscriberAccessPoints.has(connection.apName),
	)
	const publishing = publisherConnection({ controlBlock, publisher, connections })
	const onSubNetwork = publishing
		? own.find((connection) => connection.subNetwork === publishing.subNetwork)
		: undefined
	if (onSubNetwork) return { apRef: onSubNetwork.apName }
	const candidates = own.length > 0 ? own.map(({ apName }) => apName) : [...subscriberAccessPoints]
	return { apRef: undefined, candidates: [...new Set(candidates)] }
}

/** The `ConnectedAP` of the publisher through which a control block is published. */
function publisherConnection(params: {
	controlBlock: ChooseApRefParams['controlBlock']
	publisher: string
	connections: readonly ConnectedApNode[]
}): ConnectedApNode | undefined {
	const { controlBlock, publisher, connections } = params
	const { record, ancestry } = controlBlock
	const ofPublisher = connections.filter((connection) => connection.iedName === publisher)
	const addressTag = ADDRESS_TAG_BY_CONTROL_BLOCK.get(record.tagName)
	if (!addressTag) {
		const accessPoint = ancestry.findLast((ancestor) => ancestor.tagName === 'AccessPoint')
		const name =
			accessPoint && readAttribute({ record: accessPoint, name: 'name', defaults: 'none' })
		return ofPublisher.find((connection) => connection.apName === name)
	}
	const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
	const name = readAttribute({ record, name: 'name', defaults: 'none' })
	const logicalDevice = ancestry.findLast((ancestor) => ancestor.tagName === 'LDevice')
	const ldInst =
		logicalDevice && readAttribute({ record: logicalDevice, name: 'inst', defaults: 'none' })
	return ofPublisher.find((connection) =>
		connection.publishes.some(
			(address) =>
				address.tagName === addressTag &&
				((Boolean(uuid) && address.cbUuid === uuid) ||
					(address.cbName === name && address.ldInst === ldInst)),
		),
	)
}
