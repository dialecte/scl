import type { DataflowContext } from '../query/dataflow-context.types'
import type { IedNode } from '../query/ied-section.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'
import type * as Core from '@dialecte/core'

/** A parameter revision (`paramRev` of a name plate) raised for a parameter value written or cleared in a configuration file. */
export type ParamRevChange = {
	val: Scl.Ref<'Val'>
	from: string
	to: string
}

/**
 * A parameter revision a verb does not raise: the value written is `INT32`-free (`invalid`), or 10000 above it passes
 * `INT32` (`overflow`). The `Val` it sits in when the logical node states it; the logical node always.
 */
export type ParamRevNotRaised = {
	logicalNode: Scl.Ref<'LN' | 'LN0'>
	val?: Scl.Ref<'Val'>
	value: string
	refusal: RevisionRefusal
}

/** What `raiseParamRevs` did: the revisions raised, and those it could not. */
export type RaisedParamRevs = { raised: ParamRevChange[]; notRaised: ParamRevNotRaised[] }

/** What `planParamRevs` reads and decides over: the logical nodes raised, what is written already and what is staged. */
export type PlanParamRevsParams = {
	context: DataflowContext
	logicalNodes: readonly IedNode<'LN' | 'LN0'>[]
	/** Ids of records written already: a name plate holding one is left to that write. */
	skip?: ReadonlySet<string>
	/**
	 * The records the transaction or an earlier step deleted, as they were. The plan reads the document after them, where a
	 * deleted part is absent: a revision whose part is among them is left deleted, not created again.
	 */
	deleted?: readonly PendingRecord[]
	/** The records written already, by id (a record staged by the transaction or an earlier step). */
	pending?: ReadonlyMap<string, PendingRecord>
}

/** A revision to raise: the name plate it sits in, the value it states and the value it takes. */
export type ParamRevPlan = { plate: NamePlate; from: string; to: string }

/** What `planParamRevs` decided: the revisions to raise, and those it does not raise. */
export type PlannedParamRevs = { raises: ParamRevPlan[]; notRaised: ParamRevNotRaised[] }

export type RaiseParamRevsParams = {
	tx: Core.Transaction<Config>
	context: DataflowContext
	logicalNodes: readonly IedNode<'LN' | 'LN0'>[]
}

/** The name plate revision of a logical node as the instance holds it: the parts that exist. */
export type NamePlate = {
	node: IedNode<'LN' | 'LN0'>
	doi?: Core.AnyTrackedRecord
	dai?: Core.AnyTrackedRecord
	val?: Core.AnyTrackedRecord
}

/** A record the transaction or an earlier commit step wrote, whatever its tag. */
export type PendingRecord = Scl.RawRecord<Scl.ElementsOf>
