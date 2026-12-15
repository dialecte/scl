import type { UpdateParams } from '../connection-landings-test-steps.types'

/** The tags of the groups a held connection's update lists. */
export type DependencyTag = 'GSE' | 'SMV' | 'GSEControl' | 'SampledValueControl' | 'P'

/**
 * A group told by what its source record is called: the `cbName` of a `GSE` / `SMV`, the `name` of a control block, the
 * `type` of a `P`. The group id is built from that record, never written.
 */
export type GroupRef = {
	tag: DependencyTag
	name: string
}

/** A group named by its source record, and what the decisions do with it. */
export type NamedGroup = GroupRef & {
	action: 'accept' | 'skip'
}

/** The update deciding every group the report lists, then the groups named. */
export type UpdateNamingParams = Pick<UpdateParams, 'target' | 'sourceQuery'> & {
	named: NamedGroup[]
}

/** The apply of the update under `every-change`, the groups named by id left out of the decisions. */
export type ApplyLeavingOutParams = Pick<UpdateParams, 'target' | 'sourceQuery'> & {
	leaveOut: GroupRef[]
}
