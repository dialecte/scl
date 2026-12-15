import type { CONNECTION_LANDING_REFUSALS } from './connection-landings.constants'
import type { IedCommunicationDescription } from './read-ied-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/** Where the consumer lands one connection of the source: a subnetwork the project holds, or one the placement adds. */
export type ConnectionLanding = { existing: Scl.Ref<'SubNetwork'> } | { create: { name: string } }

/** By the source `ConnectedAP`'s record id. Absent entry: the standard default (lineage, else name, else added whole). */
export type ConnectionLandings = ReadonlyMap<string, ConnectionLanding>

/** The connections of one source subnetwork that land together, and what is left out of that subnetwork for them. */
export type LandedSource = {
	source: Scl.Ref<'SubNetwork'>
	/** The source records the landing leaves out: every other connection of the file. */
	leaveOut: ReadonlySet<string>
	/** The connections (source record ids) that land together. */
	connections: ReadonlySet<string>
}

/** Connections of a source subnetwork landed on a subnetwork the project holds. */
export type ExistingLanding = LandedSource & { target: Scl.Ref<'SubNetwork'> }

/** Connections landed on a subnetwork the placement adds. */
export type CreatedLanding = {
	name: string
	/** The `type` of the sources, mandatory on a subnetwork. */
	type: string | undefined
	/** The source subnetwork of the landing's name: the created subnetwork is a copy of it, settings included. */
	settingsFrom?: Scl.Ref<'SubNetwork'>
	sources: LandedSource[]
}

/** What `planConnectionLandings` gives (internal). */
export type PlannedLandings = {
	/** What the default placement leaves out: the landed and left-out connections, and the subnetworks left with none. */
	defaultLeaveOut: ReadonlySet<string>
	existing: ExistingLanding[]
	created: CreatedLanding[]
}

/** A subnetwork of the source, by its record id. */
export type SourceSubNetwork = {
	ref: Scl.Ref<'SubNetwork'>
	name: string
	type: string | undefined
	/** The uuid the file gives it: the lineage a project subnetwork pairs with. */
	uuid?: string
}

export type PlanConnectionLandingsParams = {
	description: IedCommunicationDescription
	/** The subnetworks of the source's Communication, by record id. */
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	connectionLandings?: ConnectionLandings
	/** Source `ConnectedAP` ids not placed (other ids are not the plan's). */
	leftOut?: ReadonlySet<string>
}

export type ConnectionLandingRefusalReason = (typeof CONNECTION_LANDING_REFUSALS)[number]

/** The first refusal: its reason, the source connection and the subnetwork it names. */
export type ConnectionLandingRefusal = {
	reason: ConnectionLandingRefusalReason
	connection?: { id: string }
	subNetwork?: Scl.Ref<'SubNetwork'> | { name: string }
}

/** A subnetwork of the project's Communication, with the lineage the placement pairs it by. */
export type ProjectSubNetwork = {
	ref: Scl.Ref<'SubNetwork'>
	name: string
	type?: string
	lineage?: string
}

export type FindConnectionLandingRefusalParams = {
	/** The IED's own connections in the file's order: their record id, the access point they name and their subnetwork. */
	connections: ReadonlyMap<string, { apName: string; network: string }>
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	projectSubNetworks: readonly ProjectSubNetwork[]
	connectionLandings?: ConnectionLandings
	leftOut?: ReadonlySet<string>
	/** An update: the connections the project already holds for the IED, by access point name and project subnetwork id. */
	heldConnections?: readonly { apName: string; network: string }[]
}

/** A source connection of the IED an update brings: the project access point it lands on, and its subnetwork. */
export type UpdateSourceConnection = {
	/** The record id of the project's access point the source access point lands on, when the IED holds it. */
	accessPoint: string | undefined
	/** The record id of the source subnetwork. */
	network: string
}

/** A connection the project holds for the IED: the project access point it names, and its subnetwork. */
export type ProjectConnection = {
	id: string
	accessPoint: string | undefined
	/** The record id of the project subnetwork. */
	network: string
}

export type ClassifyUpdateConnectionsParams = {
	/** The IED's own connections in the new version, by record id. */
	sourceConnections: ReadonlyMap<string, UpdateSourceConnection>
	projectConnections: readonly ProjectConnection[]
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	projectSubNetworks: readonly ProjectSubNetwork[]
}

export type ReadUpdateConnectionsParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the new version. */
	sourceIedRef: Scl.Ref<'IED'>
	/** The IED of the project. */
	instanceRef: Scl.Ref<'IED'>
	/** The name the project gives it. */
	iedName: string
	/** Where the new version's elements land in the project's IED (see `readInstanceRedirects`). */
	redirectMappings: readonly RedirectMapping[]
	matchKey: MatchKey
	description: IedCommunicationDescription
}

/** What an update does with one connection of the new version (see `classifyUpdateConnections`). */
export type UpdateConnectionKind =
	| { kind: 'connected'; project: string; moved?: undefined }
	| {
			/**
			 * The access point's one connection on each side, on subnetworks that do not pair: the project's connection, on
			 * its own subnetwork (`subNetwork`), stands for the new version's, on the one named `sourceSubNetwork` there.
			 */
			kind: 'connected'
			project: string
			moved: true
			subNetwork: Scl.Ref<'SubNetwork'>
			sourceSubNetwork: string
	  }
	| { kind: 'unconnected' }
	| { kind: 'added' }

export type PairedSubNetworkParams = {
	projectSubNetworks: readonly ProjectSubNetwork[]
	source: SourceSubNetwork | undefined
}
