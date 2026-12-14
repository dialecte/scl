import type { Config, Scl } from '@/v2019C1/config'
import type {
	IedCollisions,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type {
	DiffReport,
	InstanceCorrelation,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { FileCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/file-communication.types'
import type { IedSpecification } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-specification.types'
import type { DecisionMappings, ReportPass } from '@/v2019C1/extensions/lifecycle/mapping'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type { AnyTrackedRecord } from '@dialecte/core'
import type * as Core from '@dialecte/core'

export type ReportIedParams = {
	/** The guard's reads of the report (absent: one set for each diff). */
	guard?: GuardReads
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	/** The root of the project the IED is placed under. */
	anchor: Scl.Ref<'SCL'>
	/** The operation: the one the report's target decided (see `reportTargetOf`), required by `reportIed`. */
	scenario?: LifecycleScenario
	/** The type of file the source is, from its extension. */
	fileType: SclFileType | undefined
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
	/** The consumer's choices for the specification the file carries: where each of its levels lands. */
	decisionMappings?: DecisionMappings
	/** What the whole report already listed and named. */
	pass?: ReportPass
	/** The IED of the project an update starts from: required when the project holds several instances. */
	targetInstance?: Scl.Ref<'IED'>
	/** What tells an element the template dropped from one the project added, read once for the whole report. */
	removalBase: RemovalBase
	/** What a first placement does with a name the project holds: see `IedCollisions`. */
	collisions?: IedCollisions
}

/** An IED update's parameters, its policy, and the Communication of both versions of the file. */
export type ReportFileCommunicationParams = ReportIedParams & {
	policy: ScenarioPolicy
	communications: FileCommunications
	/** Where a connection of the other version lands: on the open document's IED and access points as paired. */
	redirectMappings: readonly RedirectMapping[]
}

/** The IED's report instance, the Communication's when a fork reports it, and the specification's report. */
export type WithSpecificationParams = {
	reportInstance: ReportInstance
	communicationInstances: readonly ReportInstance[]
	specification: DiffReport
}

/** An IED update's parameters, its policy, and the specification beside the IED, read once by the update. */
export type ReportSpecificationUpdateParams = ReportIedParams & {
	instance: AnyTrackedRecord
	policy: ScenarioPolicy
	specification: IedSpecification | undefined
}

/** The update of the IED of the project an IED operation found, and how it found it. */
export type ReportIedUpdateParams = ReportIedParams & {
	instance: AnyTrackedRecord
	correlation: InstanceCorrelation | undefined
	/** A fork on an open ICD whose other file is a version by its device only. */
	version?: 'not-proven'
	policy: ScenarioPolicy
}

/** The update of an IED, what it holds (its removal base) and the file's own Communication, when it is a fork's. */
export type ReportIedInstanceParams = ReportIedUpdateParams & {
	removalBase: RemovalBase
	fileCommunications: FileCommunications | undefined
}

/** The report instance of the IED an update changes, and the pairings its walk's key pass made. */
export type ReportedIedInstance = {
	reportInstance: ReportInstance
	keyPairings: KeyPairings | undefined
}

/** An IED update's parameters, what it holds, the file's Communication when it keeps one, and what the IED walk paired. */
export type ReportCommunicationInstancesParams = ReportIedUpdateParams & {
	removalBase: RemovalBase
	fileCommunications: FileCommunications | undefined
	keyPairings: KeyPairings | undefined
}

/** A report and the warnings it also tells. */
export type WithWarningsParams = {
	report: DiffReport
	warnings: readonly ReportWarning[]
}
