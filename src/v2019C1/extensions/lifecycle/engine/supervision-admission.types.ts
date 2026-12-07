import type { SUPERVISION_LIMIT_REASONS } from './supervision-admission.constants'
import type { AnyRefOrRecord } from '@dialecte/core'

/** Why the project's own supervision logical node is not written: see `DiffNode.reason`. */
export type SupervisionRefusal = (typeof SUPERVISION_LIMIT_REASONS)[number]

/** The classes of supervision logical node the device's `SupSubscription` limits. */
export type SupervisionClass = 'LGOS' | 'LSVS'

/**
 * What the device's `SupSubscription` tells of one category of supervision logical nodes of an IED: `over-max`, the
 * ones written pass the maximum; `last-removed`, the file drops the last one and one is kept (`logicalNode`).
 */
export type SupervisionFinding = {
	lnClass: SupervisionClass
	maximum: number
	/** How many the update writes of the category. */
	written: number
} & ({ kind: 'over-max' } | { kind: 'last-removed'; logicalNode: AnyRefOrRecord })

/** The project's own supervision logical nodes an update refuses or keeps, read once for the IED. */
export type SupervisionAdmission = {
	/** The project's logical nodes (by id) the update removes, whatever the decisions, and why. */
	refused: ReadonlyMap<string, SupervisionRefusal>
	/** The project's logical nodes (by id) the file drops that stay: the last of a category whose maximum is above 0. */
	keptLast: ReadonlySet<string>
	findings: readonly SupervisionFinding[]
}

/** Whether the file's `LNodeType` of `sourceId` and the project's of `instanceId` are the same type. */
export type SameLnType = (params: { sourceId: string; instanceId: string }) => Promise<boolean>
