import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/** A carried IED as a placement wrote it: the template's IED, its copy, and what was cloned of it. */
export type PlacedCarriedIed = {
	source: Scl.Ref<'IED'>
	placed: Scl.Ref<'IED'>
	/** The IED's name in the template. */
	sourceName: string
	/** The name its copy was written under. */
	name: string
	/** The IED's own subtree, each source record and its copy. */
	cloneMappings: readonly Scl.CloneMapping[]
	/** What its Communication part cloned. */
	connections: readonly Scl.CloneMapping[]
}

export type FollowCarriedNamesParams = {
	sourceQuery: Core.Query<Config>
	/** The carried IEDs placed, their names final. */
	placed: readonly PlacedCarriedIed[]
	/** Everything the placement cloned: the topology's records and the IEDs'. */
	cloneMappings: readonly Scl.CloneMapping[]
}

/** A carried IED whose copy took another name than the template's. */
export type CarriedRename = {
	placed: PlacedCarriedIed
	from: string
	to: string
}

export type RenamesParams = { renames: readonly CarriedRename[] }

export type FollowNamesOnlyParams = RenamesParams & {
	sourceQuery: Core.Query<Config>
	/** The cloned specified namings and tuple references, each with its template record. */
	named: readonly Scl.CloneMapping[]
}

export type NamesOnlyUpdateParams = RenamesParams & {
	/** The template record of a cloned specified naming or tuple reference. */
	record: AnyRawRecord
}

/** What a cloned record naming a renamed IED by name only is written with: its attributes, or an `IEDName`'s text. */
export type NamesOnlyUpdate = { attributes?: Record<string, string>; value?: string }

export type FollowObjectReferenceValuesParams = RenamesParams & {
	/** Every carried IED as placed: the values of any of them may name a renamed one. */
	placed: readonly PlacedCarriedIed[]
}
