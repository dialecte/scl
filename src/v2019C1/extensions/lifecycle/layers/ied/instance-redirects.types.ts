import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyRefOrRecord, AnyTreeRecord } from '@dialecte/core'

export type ReadInstanceRedirectsParams = {
	instance: AnyRefOrRecord
	matchKey: MatchKey
	/**
	 * What the IED walk's key pass paired (`InstanceDiff.keyPairings`, `ReconcileResult.keyPairings`): each instance
	 * element it paired stands for the source element it paired with, whatever its lineage says. Absent: lineage only.
	 */
	keyPairings?: KeyPairings
}

/** What `readInstanceRedirectsOfEach` takes: the IEDs of the project and the key their lineage is read under. */
export type ReadInstanceRedirectsOfEachParams = {
	instances: readonly AnyRefOrRecord[]
	matchKey: MatchKey
}

/** What `redirectsOfNode` takes: one node of an IED, the key its lineage is read under, and what the key pass paired. */
export type RedirectsOfNodeParams = {
	node: AnyTreeRecord
	matchKey: MatchKey
	keyPairings?: KeyPairings
}
