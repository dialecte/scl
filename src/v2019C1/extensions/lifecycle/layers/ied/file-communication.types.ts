import type { Config, Scl } from '@/v2019C1/config'
import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyRefOrRecord } from '@dialecte/core'
import type * as Core from '@dialecte/core'

/** The Communication of each version of the file: the other version's, and the open document's. */
export type FileCommunications = {
	source: Scl.Ref<'Communication'>
	target: Scl.Ref<'Communication'>
	/** The other version's subnetworks pinned onto the open document's of the same name (source id -> open id). */
	pinnedMatches: ReadonlyMap<string, string>
}

/** The Communication of each version, and the other version to read. */
export type PinSubNetworksParams = {
	sourceQuery: Core.Query<Config>
	source: Scl.Ref<'Communication'>
	target: Scl.Ref<'Communication'>
}

/** The other version of the file, the root of the open document, and the policy of the update. */
export type ReadFileCommunicationsParams = {
	sourceQuery: Core.Query<Config>
	anchor: Scl.Ref<'SCL'>
	policy: ScenarioPolicy
}

/** The other version's IED, the open document's, and what its IED walk paired. */
export type FileCommunicationRedirectsParams = {
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	instance: AnyRefOrRecord
	matchKey: MatchKey
	keyPairings: KeyPairings | undefined
}
