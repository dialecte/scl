import type { GroupDecider, UpdateParams } from '../connection-landings-test-steps.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** The connection tags a group is made of. */
export type ConnectionTag = 'GSE' | 'SMV'

/** The group id of each connection tag, read from the source record the group is made of: `<tag>:<source record id>`. */
export type SourceGroupIds = Record<ConnectionTag, string | undefined>

export type SourceGroupIdsParams = {
	sourceQuery: Core.Query<Config>
}

/** The decision of the groups named by the source record of a control block's address: `GSE:<id>`, `SMV:<id>`. */
export type NamedDecisions = Partial<Record<ConnectionTag, 'accept' | 'skip'>>

/** The update deciding every group the report lists (`decide`) and the groups named by id (`named`). */
export type UpdateNamingGroupsParams = UpdateParams & {
	decide: GroupDecider
	named: NamedDecisions
}
