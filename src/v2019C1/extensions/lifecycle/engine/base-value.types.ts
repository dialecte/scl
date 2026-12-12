import type { BasePairing } from './base-pairing.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** One paired element of an update: the newer version's record id and the project's. */
export type PairedIds = readonly [theirsId: string, projectId: string]

/** What the base's value of a `Val` text is read from: the pairing and the newer version's `Val`. */
export type BaseTextOfParams = {
	pairing: BasePairing
	/** The newer version's record: the pairing reaches the base through it. */
	instanceNode: AnyTreeRecord
}

/** What the base's visible attributes of an element are read from. */
export type BaseAttributesOfParams = BaseTextOfParams & {
	namesFollow: NamesFollow
}
