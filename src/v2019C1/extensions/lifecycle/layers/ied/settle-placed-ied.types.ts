import type { Config, Scl } from '@/v2019C1/config'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

/** What `settlePlacedIed` takes: an IED of a source file the placement cloned, its identity final. */
export type SettlePlacedIedParams = {
	sourceQuery: Core.Query<Config>
	/** The IED's name in the source file. */
	sourceName: string
	/** The type of file the IED was placed from, recorded in its provenance. */
	fileType: SclFileType
	/** The policy of the scenario the placement is made for. */
	policy: ScenarioPolicy
	/** The IED placed. */
	placed: Scl.Ref<'IED'>
	/** What the Communication part of the placement cloned for it. */
	connections: readonly Scl.CloneMapping[]
}
