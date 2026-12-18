import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** What {@link iedsStampedByWrites} reads the IEDs of: the writes of the commit, over the commit's query. */
export type StampedIedsParams = {
	query: Core.Query<Config>
	operations: ReadonlyArray<Scl.Operation>
}

/** How each write finds its IED. */
export type StampedTargets = {
	/** The IEDs found with no read: a written IED, or the IED a written record sits directly in. */
	iedIds: string[]
	/** The records whose ancestors are read for their IED, once each. */
	iedStarts: Scl.RawRecord<Scl.ElementsOf>[]
	/** The records whose ancestors are read for their `ConnectedAP`, once each. */
	apStarts: Scl.RawRecord<Scl.ElementsOf>[]
	/** The `ConnectedAP`s known with no read. */
	connectedAps: Scl.RawRecord<Scl.ElementsOf>[]
	/** The writes only the hook of their kind can tell. */
	read: Scl.Operation[]
}
