import type { DataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context.types'
import type { IedNode } from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type {
	KeptRegistrationReason,
	RegistrationOperation,
} from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.types'
import type {
	DiffNode,
	DiffReport,
	OtherIedImpact,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { LostEngineering } from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'

export type ReadEngineeringLostParams = {
	/** The project's context, shared with the specification check: its IED section read only when an input may end. */
	context: DataflowContext
	/** The report of the IED update as it is decided, its groups listed. */
	report: DiffReport
}

/**
 * What the report of an IED update removes and writes, read from its tree and groups: the elements a group removes
 * (`removed`), what the apply writes or removes besides, element by element (`occupied`), the entries, refused
 * supervisions and bindings it lists, and the group of each project element.
 */
export type ReportReading = {
	/** The project elements the update removes, by id: what they hold goes with them. */
	removed: ReadonlySet<string>
	/** The project elements a group's side effect deletes, by id: what they hold goes with them. */
	deletedAside: ReadonlySet<string>
	/** The project elements whose own content the apply writes (an attribute, a text or a type), by id. */
	written: ReadonlySet<string>
	/** The group deciding each project element, by its id. */
	groupOf: ReadonlyMap<string, string>
	entries: Extract<LostEngineering, { kind: 'entry-removed' }>[]
	refused: Omit<Extract<LostEngineering, { kind: 'supervision-removed' }>, 'supervised'>[]
	/** Whether the update removes an element that holds or is an input or a control block. */
	endsInputs: boolean
}

/** An input whose subscription ends: the section's node, and what it is listed as. */
export type EndingInput = {
	node: IedNode<'ExtRef'>
	listed:
		| { kind: 'input-dropped'; groupIds: readonly string[] }
		| {
				kind: 'subscription-lost'
				ied: string
				effect: Extract<OtherIedImpact['effect'], 'cleared' | 'deleted'>
				groupIds: readonly string[]
		  }
}

/** An element the bookkeeping would write, and the ids of the elements holding it. */
export type HeldElement = { id: string; holderIds: readonly string[] }

/** The commit's plan by element id, and the logical nodes of the IED section by id. */
export type PlanIndex = {
	/** The effect of each registration the plan deletes or clears. */
	effects: ReadonlyMap<string, RegistrationOperation['effect']>
	/** The reason of each registration the plan leaves as it is. */
	kept: ReadonlyMap<string, KeptRegistrationReason>
	/** The supervision values the plan clears. */
	values: ReadonlySet<string>
	logicalNodes: ReadonlyMap<string, IedNode<'LN' | 'LN0'>>
}

/** A node of a report's tree naming a project element, its id, and the node holding it. */
export type PlacedNode = { node: DiffNode; parent: DiffNode | undefined; id: string }
