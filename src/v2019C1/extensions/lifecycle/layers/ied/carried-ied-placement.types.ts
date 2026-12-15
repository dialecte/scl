import type { ConnectionLandings, SourceSubNetwork } from './connection-landings.types'
import type { IedCommunicationDescription } from './read-ied-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { DecisionGroup, InstanceDiff } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { BoundIed, BoundIedsParams } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/** What `describeCarriedIedPlacement` takes: the IED of a source file placed for the first time, and where. */
export type CarriedIedPlacementParams = {
	sourceQuery: Core.Query<Config>
	iedRef: Scl.Ref<'IED'>
	/** The root of the project the IED is placed under. */
	anchor: Scl.Ref<'SCL'>
	matchKey: MatchKey
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
	/** The IED's slice of the source Communication, read by the caller. */
	description: IedCommunicationDescription
	/** The source Communication's subnetworks, read by the caller. */
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	/** Where the IED's connections land, and which are not placed (see `ConnectionLandings`). */
	connectionLandings?: ConnectionLandings
	leftOut?: ReadonlySet<string>
}

export type WithCompanionParams = {
	instanceDiff: InstanceDiff
	iedRef: Scl.Ref<'IED'>
	/** What the IED's Communication part adds to the project's, when the source holds one for it. */
	companion: InstanceDiff | undefined
}

/** What `readCarriedIeds` takes: the scope a substation template places, and the LNodes the placement writes. */
export type ReadCarriedIedsParams = {
	scopeRef: BoundIedsParams['scopeRef']
	/** The template's LNodes the placement adds (record ids): an IED bound to none of them is not carried. */
	placedLNodeIds: ReadonlySet<string>
}

/** What `readScopeBoundIeds` takes: the scope a substation template places, and what it leaves out of it. */
export type ReadScopeBoundIedsParams = {
	scopeRef: BoundIedsParams['scopeRef']
	/** The template's elements the placement leaves out (record ids): an LNode among them binds nothing. */
	leftOut: ReadonlySet<string>
}

/** What `linkCarriedIedBindings` takes: the carried IEDs with their ties, their groups, and the placement's others. */
export type LinkCarriedIedBindingsParams = {
	carriedIeds: readonly BoundIed[]
	/** The groups of the carried IEDs' instances. */
	iedGroups: readonly DecisionGroup[]
	/** The groups of the template's frame and primaries. */
	placementGroups: readonly DecisionGroup[]
}
