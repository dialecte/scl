import type { Config, Scl } from '@/v2019C1/config'
import type { TakeOvers } from '@/v2019C1/extensions/lifecycle/contract.types'
import type * as Core from '@dialecte/core'

export type FollowSourceIedNameParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the source file. */
	iedRef: Scl.Ref<'IED'>
	/** The IED of the project the update wrote. */
	instanceRef: Scl.Ref<'IED'>
	/** What the update added: each source record and its copy. */
	added: readonly Scl.CloneMapping[]
	/** The values the consumer took the source's for (`Resolution.takeOver`). */
	takeOver: TakeOvers | undefined
	/** The project's values the update wrote the newer version's text into, given the version the IED was placed from. */
	writtenValueIds?: ReadonlySet<string>
}
