import type { AssertIedPlacementParams } from './assert-ied-placement.types'
import type { Scl } from '@/v2019C1/config'
import type { InstanceCorrelation } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { LifecycleRefusalReason } from '@/v2019C1/extensions/lifecycle/refusal.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { AnyTrackedRecord } from '@dialecte/core'

export type ResolveIedInstanceParams = AssertIedPlacementParams & {
	/** The IED of the project the update starts from: required when the project holds several instances. */
	targetInstance: Scl.Ref<'IED'> | undefined
}

/** The uuid of the source IED, and the attribute the fork matches it by. */
export type ForkedIedParams = {
	uuid: string | undefined
	matchKey: MatchKey
}

/**
 * The IED of the project an IED operation updates, and how it was found (`correlation`, an update only): `undefined` for
 * a first placement.
 */
export type IedInstanceAnswer = {
	instance: AnyTrackedRecord | undefined
	correlation?: InstanceCorrelation
}

/** The IED an update from a device file may start from, and the file type it reads. */
export type StartedFromParams = {
	targetInstance: Scl.Ref<'IED'>
	fileType: SclFileType | undefined
	matchKey: MatchKey
}

/** The IED started from, or why it is not one: a real IED of the file's type carrying no lineage (`no-lineage`). */
export type StartedFromAnswer = { instance: AnyTrackedRecord } | 'no-lineage' | undefined

/** The instance among those carrying the source IED's lineage the update starts from. */
export type NamedInstanceParams = {
	instances: readonly AnyTrackedRecord[]
	targetInstance: Scl.Ref<'IED'> | undefined
}

/** A refusal `TARGET_INSTANCE_REQUIRED`: the instances found by lineage, and why none is updated. */
export type TargetInstanceRequiredParams = ResolveIedInstanceParams & {
	instances: readonly AnyTrackedRecord[]
	reason: Extract<
		LifecycleRefusalReason,
		'no-instance' | 'no-lineage' | 'not-an-instance' | 'several-instances'
	>
}
