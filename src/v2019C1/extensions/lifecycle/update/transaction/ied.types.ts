import type { Config, Scl } from '@/v2019C1/config'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type {
	IedCollisions,
	SupervisionPolicy,
	Keeps,
	NotPermittedRule,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	DecisionGroup,
	DecisionMap,
	DiffReport,
	InstanceCorrelation,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { KeyPairings } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { ProjectFileUuid } from '@/v2019C1/extensions/lifecycle/engine/project-file-entries.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { EditViews } from '@/v2019C1/extensions/lifecycle/engine/value-ownership.types'
import type { PlacedIedFileType } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import type {
	ConnectionLandings,
	SourceSubNetwork,
} from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { FileCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/file-communication.types'
import type { IedCommunicationDescription } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { MatchKey, ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

export type UpdateIedParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the template file. */
	iedRef: Scl.Ref<'IED'>
	/** The root of the project. */
	anchor: Scl.Ref<'SCL'>
	/** The type of file the template is (an ISD's or an ICD's IED is updated): the revision the IED records. */
	fileType: PlacedIedFileType
	/** The IED of the project the update starts from: required when the project holds several instances. */
	targetInstance?: Scl.Ref<'IED'>
	/**
	 * `template` (the default): a newer revision of the template the IED was placed from. `fork`: another version of the
	 * open ISD, whose IED it updates by uuid, following the other version.
	 */
	scenario?: 'template' | 'fork'
	/** The version of the template file the IED was placed from (`template` only): see `IedTemplateBase`. */
	baseQuery?: Core.Query<Config>
	/**
	 * The report the decisions answer. It runs this update only if made for it: every field of its target is compared
	 * as `apply` compares it (`REPORT_TARGET_MISMATCH`, `meta.field`), `targetInstance` included; an ICD reported with
	 * no scenario and no `targetInstance` places a new IED and is refused on `scenario`. Absent: everything the revision
	 * brings is written.
	 */
	report?: DiffReport
	decisions?: DecisionMap
	keepNameTypesFrom?: KeepNameTypesFrom
	/** The values the project keeps that the consumer takes the template's for (`Resolution.takeOver`). */
	takeOver?: TakeOvers
	/** What the update does with a project edit of a part only the device may change (`Resolution.notPermitted`). */
	notPermitted?: NotPermittedRule
	/** The not-permitted edits the consumer keeps (`Resolution.keep`). */
	keep?: Keeps
	/** What an update given no version does with the project's supervision (`Resolution.supervision`). */
	supervision?: SupervisionPolicy
	/** The consumer's choices for the specification: where its levels land (`Resolution.mappings`). */
	decisionMappings?: DecisionMappings
	/**
	 * A first placement (the project holds no instance): what a name another IED holds does, see `IedCollisions`; a fork
	 * refuses it by default, `number` numbers it; a name given in the decisions is placed (`values.name`).
	 */
	collisions?: IedCollisions
	/** Where the IED's connections land, by the source `ConnectedAP`'s record id (see `ConnectionLandings`); the connections the project already holds for the IED ignore it. */
	connectionLandings?: ConnectionLandings
	/** The source `ConnectedAP`s (record ids) not placed. */
	leftOut?: ReadonlySet<string>
}

export type ReconcileIedParams = Omit<UpdateIedParams, 'fileType' | 'targetInstance'> & {
	/** The type of file the template is: the revision the IED records. */
	fileType: SclFileType
	/** The IED of the project the update starts from (see `resolveIedScenario`). */
	instance: AnyTrackedRecord
	/** How the IED was found (see `resolveIedScenario`): a started-from IED's root is held whatever its lineage says. */
	correlation: InstanceCorrelation | undefined
	/** An update from an IID of the project's own IED: the revision is recorded whatever the policy writes, when the update brings a change. */
	updatesProjectIed: boolean
	/** The scenario's policy, read once at the verb's entry. */
	policy: ScenarioPolicy
	removalBase: RemovalBase
	placeholderLineages: PlaceholderLineages
}

/** An IED update's parameters and the Communication of both versions of the file. */
export type ReconcileFileCommunicationParams = ReconcileIedParams & {
	communications: FileCommunications
	/** Where a connection of the other version lands: on the open document's IED and access points as paired. */
	redirectMappings: readonly RedirectMapping[]
}

/** An IED update's parameters, the IED's ref, the scenario's key and what the walk's key pass paired. */
export type ConnectAccessPointsParams = ReconcileIedParams & {
	instanceRef: Scl.Ref<'IED'>
	matchKey: MatchKey
	keyPairings: KeyPairings | undefined
	/** The IED's slice of the source Communication and the source's subnetworks, read once by the update. */
	description: IedCommunicationDescription
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
}

/** An IED update's parameters, what it holds (its removal base) and the IED's groups in the report. */
export type ReconcileIedTreeParams = ReconcileIedParams & {
	removalBase: RemovalBase
	groups: DecisionGroup[]
	/** The guard's reads of the IED's update, shared with the subscriptions it loses. */
	guard: GuardReads
	/** The project's edits read at the entry (`readEditViews`), given a base: the reconcile reads no more. */
	editViews?: EditViews | undefined
	/** Whether the update is given the version the IED was placed from, and it paired: resolved once, by the update. */
	checkedBase: boolean
	/** The project's own file uuid, read once by the update when its walk meets an entry. */
	projectFileUuid: ProjectFileUuid
}

/** An IED update that wrote something of the file: the IED, and what the update added. */
export type SettleRevisionParams = ReconcileIedParams & {
	instanceRef: Scl.Ref<'IED'>
	added: readonly Scl.CloneMapping[]
	/** Whether the update writes a change of the source (given no report, every change is written): an update from an IID records its file only then. */
	bringsChange: boolean
	/** The project's edits read at the entry: the values the update wrote the newer version's text into follow the IED's name. */
	editViews?: EditViews | undefined
}

/** An IED update's parameters, the IED and its groups in the report: what gives way to the source is decided with them. */
export type GiveWayParams = ReconcileIedParams & {
	instanceRef: Scl.Ref<'IED'>
	removalBase: RemovalBase
	groups: DecisionGroup[]
}

/** What an IED update refuses before it writes: the project's tree, the pairing of its removal base, the update's decisions. */
export type AssertNoUndecidedParams = {
	removalBase: RemovalBase
	/** The project's IED as it stands before the update; absent when the document no longer holds it. */
	instanceTree: AnyTreeRecord | undefined
	reconcileParams: ReconcileIedParams
}
