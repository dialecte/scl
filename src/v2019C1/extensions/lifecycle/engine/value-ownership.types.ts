import type { BasePairing } from './base-pairing.types'
import type { IedCapabilities, OwnershipPolicy } from './change-ownership.types'
import type {
	DecisionRequiredReason,
	KeptTextChange,
	ReportInstance,
	TextChange,
} from './diff.types'
import type { NotPermittedEdits } from './not-permitted.types'
import type { SupervisionAdmission } from './supervision-admission.types'
import type { ThreeWayView } from './three-way.types'
import type { TypeComparison } from './type-change.types'
import type { Config } from '@/v2019C1/config'
import type {
	ValueDefinition,
	ValueTypes,
} from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type {
	Keeps,
	NotPermittedRule,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'
import type { MatchKey, NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/** A value of the template the project may set: the values its enumeration allows, when it has one. */
export type SettableValue = { allowed?: ReadonlySet<string> }

/** A value of the template: its data attribute's functional constraint, and what the project may set of it. */
export type HeldValue = { fc?: string; settable?: SettableValue }

/**
 * What the update does to the name plate revision of a logical node, by the template's `Val` record id: `raise` writes
 * `to` (the project's, raised); `keep` leaves the project's, the parameters it counts being unchanged.
 */
export type RevisionDecision =
	| { kind: 'raise'; to: string }
	| { kind: 'keep' }
	| ({ kind: 'refused'; revision: string } & RefusedRevision)

/** Why a revision is not raised: `value` is no integer of its type (`invalid`) or `value` plus the step passes it (`overflow`). */
export type RefusedRevision = { refusal: RevisionRefusal; value: string }

/** What a value is held to, with the functional constraint of its data attribute. */
export type HeldDefinition = ValueDefinition & { fc?: string }

/** Per template `Val` record id, what the project may do with it: only the values it may set are listed. */
export type SettableValues = ReadonlyMap<string, SettableValue>

/** Where a walk down an IED's data stands in the types: a logical node, a data object or a data attribute type. */
export type TypeContext = { kind: 'logical-node' | 'object' | 'attribute'; id: string }

/** What the project keeps of a template's values, for one report or apply. */
export type ValueOwnership = {
	settableValues: SettableValues
	/** The name plate revisions the update raises or keeps, by the template's `Val` id: see `readRevisionRaises`. */
	revisionRaises: ReadonlyMap<string, RevisionDecision>
	/** What the device file's Services let the system tool configure, and its name plate revisions. */
	policy: OwnershipPolicy
	/** The data instances of the project naming data the template's type no longer holds: see `readLostDataInstances`. */
	lostData: ReadonlySet<string>
	/** The project elements whose kept value the consumer takes the template's for: see `resolveTakeOvers`. */
	takeOver: TakenOver
	/**
	 * Whether the names the system tool gives the logical devices (`ldName`) are the project's: the template's IED lets
	 * it name them (`Services/ConfLdName`) and the instance's names are the project's (`namesFollow: 'project'`).
	 */
	projectNamesLogicalDevices: boolean
	/** What the project edited of the device's own parts, and what the update does with it: see `readNotPermitted`. */
	notPermitted: NotPermittedEdits
	/** The settable values compared with the version the IED was placed from: see `readThreeWay`. */
	threeWay: ThreeWayView
	/** The project's own supervision logical nodes the device's `SupSubscription` refuses or keeps: see `readSupervisionAdmission`. */
	supervision: SupervisionAdmission
}

/** A matched element's text compared, as the report lists it and the apply writes it. */
export type TextComparison = {
	textChange?: TextChange
	keptTextChange?: KeptTextChange
	takenOver?: true
	requiresDecision?: DecisionRequiredReason
	/** The name plate revision the update does not raise, with why: the report warns. */
	revisionNotRaised?: { revision: string } & RefusedRevision
}

/** The values a consumer takes over in one subtree of the project: every one (`all`), or those of the elements `ids`. */
export type TakenOver = { all: boolean; ids: ReadonlySet<string> }

/** What `readValueOwnership` reads an update's values from. */
export type ReadValueOwnershipParams = {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
	matchKey: MatchKey
	takeOver: TakeOvers | undefined
	/** What the update does with a project edit of a part only the device may change (`Resolution.notPermitted`). */
	notPermitted?: NotPermittedRule
	/** The not-permitted edits the consumer keeps (`Resolution.keep`). */
	keep?: Keeps
	/** The project, the version the IED was placed from and the newer version, paired: see `readBasePairing`. */
	basePairing?: BasePairing
	/** The views of the project's edits an earlier read made (`readEditViews`): read once per apply, not again. */
	editViews?: EditViews | undefined
	/** Whose names and values: `'source'` (a fork) keeps none of the project's values. */
	namesFollow: NamesFollow
	/** Every source element the walk lands on an instance element (`KeyPairings.matches`). */
	matches: ReadonlyMap<string, string>
	/** Whether the project's supervision stays its own (see `keepsSupervision`). */
	keepsSupervision?: boolean
	/** The project's query and the types read on each side: the type a supervision logical node references. */
	targetQuery: Core.Query<Config>
	typeComparison: TypeComparison
}

/** What an update reads the ownership of its values from: the device file's tree, the project's, and how names follow. */
export type ReadOwnershipInputsParams = {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
	namesFollow: NamesFollow
	/** Whether the project's supervision stays its own (see `keepsSupervision`). */
	keepsSupervision?: boolean
	/** The newer version's types, read already with the pairing: not read again. */
	valueTypes?: ValueTypes
}

/** What `readOwnershipInputs` reads, once per update. */
export type OwnershipInputs = {
	capabilities: IedCapabilities
	policy: OwnershipPolicy
	projectNamesLogicalDevices: boolean
	settableValues: SettableValues
	/** The values the device file holds, with what the project may set of them. */
	held: [string, HeldValue][]
	/** The template's types, read only when either tree holds data. */
	types: ValueTypes | undefined
}

/** What `readNotPermittedAtEntry` reads the project's edits of the device's parts from. */
export type ReadEditViewsParams = ReadOwnershipInputsParams & {
	notPermitted?: NotPermittedRule
	keep?: Keeps
	takeOver: TakeOvers | undefined
	basePairing: BasePairing | undefined
}

/** The report's instances and the keeps the consumer names. */
export type AssertKeepsOfferedParams = {
	instances: readonly ReportInstance[]
	keep: Keeps | undefined
}

/** What an update reads of the project's edits against the version the IED was placed from, once. */
export type EditViews = {
	notPermitted: NotPermittedEdits
	threeWay: ThreeWayView
}
