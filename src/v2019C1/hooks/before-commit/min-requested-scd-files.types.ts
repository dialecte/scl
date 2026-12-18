import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** What {@link iedIdsSettledBy} reads: the commit's operations, the current SCD's file uuid, over the commit's query. */
export type SettledByParams = {
	query: Core.Query<Config>
	operations: ReadonlyArray<Scl.Operation>
	fileUuid: string
}
