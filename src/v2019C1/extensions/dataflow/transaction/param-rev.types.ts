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
