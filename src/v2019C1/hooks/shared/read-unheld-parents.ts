import { toRawRecord } from '@dialecte/core/helpers'

import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * One level of a climb through parents: the parents the operations do not hold, read in one read, by id (none read
 * when every parent is held).
 */
export async function readUnheldParents(
	query: Core.Query<Config>,
	params: { unread: ReadonlyMap<string, Scl.Ref<Scl.ElementsOf>> },
): Promise<Map<string, Scl.RawRecord<Scl.ElementsOf>>> {
	const { unread } = params
	if (unread.size === 0) return new Map()
	const records = await query.getRecords<Scl.ElementsOf>([...unread.values()])
	return new Map(
		records.flatMap((record) =>
			record ? [[record.id, toRawRecord(record) as Scl.RawRecord<Scl.ElementsOf>] as const] : [],
		),
	)
}
