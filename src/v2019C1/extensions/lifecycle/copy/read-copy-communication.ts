import { readSourceSubNetworks } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { readIedCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication'

import type { CopyCommunication } from './describe-ied-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The Communication slice of the IED a copy writes: its connections and what they hold, without the addresses (a copied
 * address would duplicate the server and multicast addresses of the original in one project). One read of the
 * Communication, one of the addresses below the connections.
 */
export async function readCopyCommunication(
	sourceQuery: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'>; sourceName: string },
): Promise<CopyCommunication> {
	const { iedRef, sourceName } = params
	const [description] = await readIedCommunications(sourceQuery, {
		ieds: [{ iedRef, iedName: sourceName }],
	})
	const connections = [...description.connections].map((id): Scl.Ref<'ConnectedAP'> => ({
		tagName: 'ConnectedAP',
		id,
	}))
	const sourceSubNetworks = await readSourceSubNetworks(sourceQuery, {
		descriptions: [description],
	})
	if (connections.length === 0) {
		return { description, sourceSubNetworks, addressIds: new Set(), holders: [] }
	}
	const below = await sourceQuery.findDescendantsOfEach(connections, { collect: ['Address'] })
	const addresses = below.flatMap(({ Address = [] }) => Address)
	const addressIds = new Set(addresses.map(({ id }) => id))
	return {
		description: { ...description, leaveOut: new Set([...description.leaveOut, ...addressIds]) },
		sourceSubNetworks,
		addressIds,
		holders: addresses.flatMap(({ parent }) =>
			parent ? [{ tagName: parent.tagName, id: parent.id }] : [],
		),
	}
}
