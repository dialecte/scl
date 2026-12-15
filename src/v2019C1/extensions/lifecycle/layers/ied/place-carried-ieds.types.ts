import type { ConnectionLandings, SourceSubNetwork } from './connection-landings.types'
import type { PlacedCarriedIed } from './follow-carried-names.types'
import type { IedCommunicationDescription } from './read-ied-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/** The project elements an input of a carried IED from an IED not carried is bound to, by the template input's record id. */
export type InputBindings = ReadonlyMap<string, readonly Core.AnyRefOrRecord[]>

/** An IED of the template a placement carries, and the name its copy is written under. */
export type CarriedIed = {
	iedRef: Scl.Ref<'IED'>
	/** The IED's name in the template. */
	sourceName: string
	/** The name its copy is written under: its claim (see `claimPlacedIedNames`). */
	name: string
	/** The records of the IED its copy is written without (a reference cut, see `planPlacementReferences`). */
	leaveOut?: ReadonlySet<string>
	/** Where its source connections land (`ConnectionLandings`). Absent: the default. */
	connectionLandings?: ConnectionLandings
	/** Source ids not placed: its own connections among them are left out. */
	leftOut?: ReadonlySet<string>
}

export type CloneCarriedIedPlacementParams = {
	sourceQuery: Core.Query<Config>
	/** The IEDs of the template placed, in document order, with the names their copies take. */
	ieds: readonly CarriedIed[]
	/** The IEDs' slices of the source Communication, aligned with `ieds`, read by the caller. */
	descriptions: readonly IedCommunicationDescription[]
	/** The source Communication's subnetworks, read by the caller. */
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	/** The root of the project the IEDs are placed under. */
	anchor: Scl.Ref<'SCL'>
	/** The policy of the scenario the placement is made for: the parent's. */
	policy: ScenarioPolicy
	/** Type-dedup name authority, forwarded to `importTypes`. */
	keepNameTypesFrom?: KeepNameTypesFrom
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
	placeholderLineages?: PlaceholderLineages
}

export type ClonedCarriedIeds = {
	/** Each IED as cloned, in the order given. */
	placed: PlacedCarriedIed[]
	/** Everything cloned: the IEDs and their connections. */
	cloneMappings: Scl.CloneMapping[]
	/** Source records the connections were poured into the project's own elements for. */
	redirectMappings: RedirectMapping[]
}

export type SettleCarriedIedsParams = {
	sourceQuery: Core.Query<Config>
	/** The type of file the template is, recorded on each IED. */
	fileType: SclFileType
	policy: ScenarioPolicy
	/** The IEDs as cloned under the names they take, their identity final. */
	placed: readonly PlacedCarriedIed[]
	/** Everything the placement cloned: the topology's records and the IEDs'. */
	cloneMappings: readonly Scl.CloneMapping[]
	/** The inputs from IEDs not carried the consumer binds: none bound by default. */
	inputBindings?: InputBindings
}

export type ReleaseExternalInputsParams = {
	sourceQuery: Core.Query<Config>
	placed: readonly PlacedCarriedIed[]
	inputBindings?: InputBindings
}
