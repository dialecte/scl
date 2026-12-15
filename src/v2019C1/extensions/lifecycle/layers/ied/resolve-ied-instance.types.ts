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
	/** The name of the source IED. */
	iedName: string
	/** The type of the open document; none for a document of no type. */
	openFileType: SclFileType | undefined
}

/** What the version check of a fork reads. */
export type CheckVersionParams = {
	sourceQuery: ResolveIedInstanceParams['sourceQuery']
	uuid: string | undefined
	iedName: string
	openFileType: SclFileType | undefined
	operation: ResolveIedInstanceParams['operation']
}

/** What the version check of a fork tells of the version it accepts. */
export type IedVersionAnswer = Pick<IedInstanceAnswer, 'version'>

/**
 * The IED of the project an IED operation updates, and how it was found (`correlation`, an update only): `undefined` for
 * a first placement.
 */
export type IedInstanceAnswer = {
	instance: AnyTrackedRecord | undefined
	correlation?: InstanceCorrelation
	/** A fork on an open ICD whose other file is a version by its device only: the version is not proven. */
	version?: 'not-proven'
	/** An update from an IID of the project's own IED: the file is recorded in the IED, whatever the scenario writes. */
	updatesProjectIed?: true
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

/** The type of the file a fork reads, and of the open document. */
export type UpdatesProjectIedParams = {
	fileType: SclFileType | undefined
	openFileType: SclFileType | undefined
}
