import { PUBLISHED_TAGS } from '../constants/subscribe.constants'

import { isNativeRecord } from '@/v2019C1/extensions/reference/query/find/is-native-record'
import { readAttributes } from '@/v2019C1/helpers'

import type { ConnectedApNode, PublishedAddress } from './read-connected-aps.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Every `ConnectedAP` of the document in document order, with the `GSE` / `SMV` below it, read in three reads: the
 * Communication section, not the IED section. Vendor payload is left out.
 */
// dialecte-allow duplicate-read, shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
export async function readConnectedAps(query: Core.Query<Config>): Promise<ConnectedApNode[]> {
	const connections = (await query.getRecordsByTagName('ConnectedAP')).filter(isNativeRecord)
	const gses = (await query.getRecordsByTagName('GSE')).filter(isNativeRecord)
	const smvs = (await query.getRecordsByTagName('SMV')).filter(isNativeRecord)
	const publishedBy = Map.groupBy([...gses, ...smvs], (record) => record.parent?.id)
	return connections.flatMap(function connectedAp(record): ConnectedApNode[] {
		const { iedName, apName } = readAttributes({ record, defaults: 'none' })
		if (iedName === undefined || apName === undefined || !record.parent) return []
		const publishes = (publishedBy.get(record.id) ?? []).flatMap(
			function address(published): PublishedAddress[] {
				const tagName = PUBLISHED_TAGS.find((tag) => tag === published.tagName)
				if (!tagName) return []
				const { ldInst, cbName, cbUuid } = readAttributes({ record: published, defaults: 'none' })
				return [{ tagName, ldInst, cbName, cbUuid }]
			},
		)
		return [{ subNetwork: record.parent.id, iedName, apName, publishes }]
	})
}
