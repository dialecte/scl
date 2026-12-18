import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** What {@link stampedBy} reads the IEDs of: the operation, over the commit's query. */
export type StampedByParams = {
	query: Core.Query<Config>
	operation: Scl.Operation
}

/** What {@link iedIdsSettledBy} reads: the commit's operations, the current SCD's file uuid, over the commit's query. */
export type SettledByParams = {
	query: Core.Query<Config>
	operations: ReadonlyArray<Scl.Operation>
	fileUuid: string
}

/** What {@link iedsOfChanged} reads the IEDs of: the operations that updated records, over the commit's query. */
export type IedsOfChangedParams = {
	query: Core.Query<Config>
	operations: ReadonlyArray<Scl.Operation>
}
