import type { OwnershipPolicy } from './change-ownership.types'
import type { DecisionRequiredReason, KeptTextChange, TextChange } from './diff.types'
import type { SupervisionAdmission } from './supervision-admission.types'
import type { ValueDefinition } from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'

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
