import type { Config, Scl } from '@/v2019C1/config'
import type {
	IedCollisions,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type {
	DecisionGroup,
	DiffNode,
	DiffReport,
	InstanceCorrelation,
	InstanceDiff,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { ProjectFileUuid } from '@/v2019C1/extensions/lifecycle/engine/project-file-entries.types'
import type { RedirectedSourceUuids } from '@/v2019C1/extensions/lifecycle/engine/reference-match.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type {
	ConnectionLandings,
	SourceSubNetwork,
} from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { FileCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/file-communication.types'
import type { IedCommunicationDescription } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication.types'
import type { IedSpecification } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-specification.types'
import type { DecisionMappings, ReportPass } from '@/v2019C1/extensions/lifecycle/mapping'
import type { MatchKey, ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type { AnyRefOrRecord, AnyTrackedRecord } from '@dialecte/core'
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
	/** Where the IED's connections land, and which are not placed. */
	connectionLandings?: ConnectionLandings
	leftOut?: ReadonlySet<string>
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
	/** The IED's slice of the source Communication and the source's subnetworks, read once by the caller. */
	description: IedCommunicationDescription
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	removalBase: RemovalBase
	fileCommunications: FileCommunications | undefined
	/** The project's own file uuid, read once for the report (default: read here when the walk meets an entry). */
	projectFileUuid?: ProjectFileUuid
}

/** The report instance of the IED an update changes, and the pairings its walk's key pass made. */
export type ReportedIedInstance = {
	reportInstance: ReportInstance
	/** What the update tells of the connections it ignores or lists apart. */
	warnings?: ReportWarning[]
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

export type ReportUpdateConnectionsParams = Pick<
	ReportIedUpdateParams,
	| 'sourceQuery'
	| 'iedRef'
	| 'instance'
	| 'anchor'
	| 'connectionLandings'
	| 'leftOut'
	| 'diffPolicy'
	| 'placeholderLineages'
	| 'policy'
> & {
	matchKey: MatchKey
	/** The IED's slice of the source Communication and the source's subnetworks, read once by the caller. */
	description: IedCommunicationDescription
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	/** Where a connection of the new version lands: on the IED's access points as it holds them. */
	redirectMappings: readonly RedirectMapping[]
}

/** The report's parameters with the redirect mappings indexed once. */
export type SharedReads = ReportUpdateConnectionsParams & {
	/** What the source holds for the IED, read once. */
	description: IedCommunicationDescription
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	/** The source uuids the redirect mappings name, indexed on first use and read once for every diff. */
	redirectedSourceUuids: () => Promise<RedirectedSourceUuids>
}

/** The connections an update reports: the companion of the IED's group, the groups of their own, the warnings. */
export type ReportedUpdateConnections = {
	companion: InstanceDiff | undefined
	ownGroups: DecisionGroup[]
	/** The connections of an access point the update adds: each rides the group that adds that access point. */
	added: ReportedAddedConnection[]
	/** What the new version adds in the connections the project already holds, as `Communication` trees riding the IED's group. */
	contributions: DiffNode[]
	warnings: ReportWarning[]
}

/** The connection of an access point the update adds, as it is listed. */
export type ReportedAddedConnection = {
	/** The record id of the source access point it connects. */
	accessPoint: string
	diff: InstanceDiff
}

/** Parameters of `linkConnectionDependencies`. */
export type LinkConnectionDependenciesParams = {
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	/** Every group of the instance, the connections' own groups included. */
	groups: readonly DecisionGroup[]
	/** What the new version adds in the connections the project holds (see `ReportedUpdateConnections`). */
	contributions: readonly DiffNode[]
}

/** A diff node that holds the source element it was read from, with its id. */
export type SourcedDiffNode = DiffNode & { sourceRef: AnyRefOrRecord & { id: string } }
