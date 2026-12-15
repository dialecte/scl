import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionGroup, DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

export type WithConnectionSubscribersParams = {
	/** The document the IED's newer version is read in. */
	sourceQuery: Core.Query<Config>
	/** The record id of the IED of the project the update changes. */
	instanceId: string
	groups: DecisionGroup[]
	/** What the newer version gives in the connections the project holds, as `Communication` trees. */
	contributions: readonly DiffNode[]
}

/** A changed address value of a held `GSE` or `SMV`: its group's primary, by source record id, and its holder. */
export type AddressedControlBlocks = ReadonlyMap<string, Scl.Ref<'GSE' | 'SMV'>>
