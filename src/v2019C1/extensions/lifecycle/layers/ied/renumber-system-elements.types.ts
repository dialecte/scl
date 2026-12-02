import type { Config, Scl } from '@/v2019C1/config'
import type { ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * A logical node the system tool made that gives way to the source's logical node of its key: renumbered from `from`
 * to `to` (its `inst`), for the source element `sourceId` names.
 */
export type SystemRenumbering = {
	instance: Scl.Ref<'LN'>
	sourceId: string
	from: string
	to: string
}

export type ReadSystemRenumberingParams = {
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	instanceRef: Scl.Ref<'IED'>
	matchKey: MatchKey
	/** Given a base: the displaced elements its pairing found; else the update's own key pass tells. */
	displaced?: ReadonlyMap<string, string>
}

export type PlanSystemRenumberingParams = {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
	/** The key pass's displaced elements: by source record id, the instance record id. */
	displaced: ReadonlyMap<string, string>
}

export type WithSystemRenumberingParams = {
	reportInstance: ReportInstance
	renumberings: readonly SystemRenumbering[]
}

export type WriteSystemRenumberingParams = {
	renumberings: readonly SystemRenumbering[]
	/** The source elements the decisions accept, when given: a renumbering is written with its source element's group. */
	acceptedSourceIds: ReadonlySet<string> | undefined
}
