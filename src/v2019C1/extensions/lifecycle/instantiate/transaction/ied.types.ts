import type { PLACED_IED_FILE_TYPES } from './ied.constants'
import type { Config, Scl } from '@/v2019C1/config'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type {
	IedCollisions,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CollisionOverrides } from '@/v2019C1/extensions/lifecycle/engine/decide.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { ConnectionLandings } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { PlacedCarriedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/** The files an IED is placed from: see `PLACED_IED_FILE_TYPES`. */
export type PlacedIedFileType = (typeof PLACED_IED_FILE_TYPES)[number]

export type IedParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the source file to place. */
	iedRef: Scl.Ref<'IED'>
	/** The root of the project the IED is placed under. */
	anchor: Scl.Ref<'SCL'>
	/** The type of file the source is, recorded in the IED's provenance: an IED is placed from an ISD, an ICD or an IID. */
	fileType: PlacedIedFileType
	/**
	 * The scenario the placement is made for: `instantiate` (default) or `template` place a new IED — uuids of its own,
	 * the source's as their lineage, its provenance; `fork` places the file's elements as they are, no provenance.
	 */
	scenario?: LifecycleScenario
	/** User-edited values per source element id: the IED's name the consumer chose in the review. */
	overrides?: CollisionOverrides
	/** Type-dedup name authority, forwarded to `importTypes`. Default `'target'`. */
	keepNameTypesFrom?: KeepNameTypesFrom
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
	placeholderLineages?: PlaceholderLineages
	/** The consumer's choices for the specification the file carries: where each of its levels lands. */
	decisionMappings?: DecisionMappings
	/** The source elements not placed (record ids): the specification's, and the source `ConnectedAP`s of the IED. */
	leftOut?: ReadonlySet<string>
	/** Where each source connection of the IED lands: on a subnetwork the project holds or one the placement adds. */
	connectionLandings?: ConnectionLandings
	/**
	 * What a name another IED of the project holds does: `number` (the default of a placement stamping the template's
	 * identity) gives the next free name, `refuse` (the default of a fork) refuses it with `IED_NAME_TAKEN`, the name
	 * chosen in `overrides` included, before anything is written.
	 */
	collisions?: IedCollisions
}

export type CloneSpecificationParams = IedParams & {
	/** The policy of the scenario the placement is made for. */
	policy: ScenarioPolicy
}

export type SettleOwnIedParams = CloneSpecificationParams & {
	/** The IED as cloned, under its final name. */
	own: PlacedCarriedIed
	/** Everything the placement cloned: the IED, its connections, its specification. */
	cloneMappings: readonly Scl.CloneMapping[]
}

export type IedResult = {
	/** The IED placed in the project. */
	iedRef: Scl.Ref<'IED'>
	/** Each source record and the copy made of it, for everything the placement cloned. */
	cloneMappings: Scl.CloneMapping[]
}
