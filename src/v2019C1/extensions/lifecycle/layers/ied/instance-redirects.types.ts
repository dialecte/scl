import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyRefOrRecord } from '@dialecte/core'

export type ReadInstanceRedirectsParams = {
	instance: AnyRefOrRecord
	matchKey: MatchKey
	/**
	 * What the IED walk's key pass paired (`InstanceDiff.keyPairings`, `ReconcileResult.keyPairings`): each instance
	 * element it paired stands for the source element it paired with, whatever its lineage says. Absent: lineage only.
	 */
	keyPairings?: KeyPairings
}
