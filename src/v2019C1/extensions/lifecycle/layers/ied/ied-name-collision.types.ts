import type { Config, Scl } from '@/v2019C1/config'
import type { ConstraintScope } from '@/v2019C1/extensions/lifecycle/constraints/find-constraint-violation.types'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

export type IedNameClaimParams = {
	/** The root the IED is placed under. */
	anchor: Scl.Ref<'SCL'>
	/** The name the IED would take. */
	name: string
	/** The IED itself when it is already staged, so it never collides with itself. */
	excludeId?: string
}

/** Whether a name is taken under the project root, and the name numbering would write instead. */
export type IedNameClaim = { taken: boolean; proposal: string }

export type ReadIedNameParams = {
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	/** The name the consumer chose, when it chose one. */
	chosen?: string
}

export type WithNameClaimParams = {
	/** The report instance of the first placement. */
	reportInstance: ReportInstance
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	/** What the consumer asked for, absent: the default of the identity placed with. */
	collisions: IedCollisions | undefined
	placementIdentity: ScenarioPolicy['placementIdentity']
	/** The name's claim, read with the other IEDs of the placement: absent, read against the project alone. */
	claim?: IedNameClaim
}

/** An IED of a source file placed with others, and the name the consumer chose for it, if any. */
export type PlacedIedName = {
	iedRef: Scl.Ref<'IED'>
	chosen?: string
}

export type IedNameClaimsParams = {
	sourceQuery: Core.Query<Config>
	/** The root the IEDs are placed under. */
	anchor: Scl.Ref<'SCL'>
	/** The IEDs placed together, in the order they are named. */
	ieds: readonly PlacedIedName[]
}

/**
 * The name an IED placed with others claims (its chosen name, else the source IED's), its claim (`proposal`: the name it
 * is written under), and the source IED's own name.
 */
export type PlacedIedClaim = IedNameClaim & { name: string; sourceName: string }

export type ClaimPlacedIedNamesParams = IedNameClaimsParams & {
	/** What the placement does with a taken name, resolved. */
	collisions: IedCollisions
}

export type HeldUnderParams = {
	record: Scl.TrackedRecord<'IED'>
	name: string
}

export type ClaimInScopeParams = IedNameClaimParams & {
	/** The project's IEDs, and the others of the placement as they sit. */
	scope: ConstraintScope
}

export type ResolveIedCollisionsParams = {
	/** What the consumer asked for, absent: the default of the identity placed with. */
	collisions: IedCollisions | undefined
	placementIdentity: ScenarioPolicy['placementIdentity']
}

/** Why a placement asks for a name, and the name it proposes. */
export type AskedName = { reason: 'name-taken' | 'name-template'; proposal: string }

export type AskedNameParams = {
	anchor: Scl.Ref<'SCL'>
	name: string
	/** The name's claim, already read. */
	claim: IedNameClaim
}

export type RefuseIedNameParams = {
	name: string
	/** The step of the IED name type that refused it, or `template`. */
	issue: string
}

export type RefuseInvalidNameParams = {
	/** A name the consumer chose. */
	name: string
}

export type RefuseNameChosenTwiceParams = {
	/** The IEDs placed together, with the names the consumer chose. */
	ieds: readonly PlacedIedName[]
}
