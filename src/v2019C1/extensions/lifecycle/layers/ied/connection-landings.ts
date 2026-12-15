import type {
	ClassifyUpdateConnectionsParams,
	ConnectionLandingRefusal,
	UpdateConnectionKind,
	ConnectionLandings,
	CreatedLanding,
	ExistingLanding,
	FindConnectionLandingRefusalParams,
	LandedSource,
	PlanConnectionLandingsParams,
	PairedSubNetworkParams,
	ProjectConnection,
	ProjectSubNetwork,
	PlannedLandings,
	SourceSubNetwork,
} from './connection-landings.types'

/**
 * Where each own connection of the IED goes, from the consumer's landings and left-out: the connections landed on a
 * subnetwork the project holds (`existing`), those landed on a subnetwork the placement adds (`created`), and what the
 * default placement then leaves out. Pure. Absent when no connection is landed nor left out: the default alone applies.
 */
export function planConnectionLandings(
	params: PlanConnectionLandingsParams,
): PlannedLandings | undefined {
	const { description, sourceSubNetworks } = params
	const own = description.connections
	const leftOut = new Set([...(params.leftOut ?? [])].filter((id) => own.has(id)))
	const landed = [...(params.connectionLandings ?? [])].filter(
		([id]) => own.has(id) && !leftOut.has(id),
	)
	if (landed.length === 0 && leftOut.size === 0) return undefined

	const existingByPair = new Map<string, { source: string; target: string; ids: Set<string> }>()
	const createdByName = new Map<string, Map<string, Set<string>>>()
	for (const [id, landing] of landed) {
		const network = description.connectionNetworks.get(id)
		if (!network) continue
		if ('existing' in landing) {
			const key = `${network}\u0000${landing.existing.id}`
			const pair = existingByPair.get(key) ?? {
				source: network,
				target: landing.existing.id,
				ids: new Set<string>(),
			}
			pair.ids.add(id)
			existingByPair.set(key, pair)
		} else {
			const sources = createdByName.get(landing.create.name) ?? new Map<string, Set<string>>()
			sources.set(network, new Set([...(sources.get(network) ?? []), id]))
			createdByName.set(landing.create.name, sources)
		}
	}

	const existing: ExistingLanding[] = [...existingByPair.values()].map((pair) => ({
		...landedSource({ params, network: pair.source, ids: pair.ids }),
		target: { tagName: 'SubNetwork', id: pair.target },
	}))
	const created: CreatedLanding[] = [...createdByName].map(([name, sources]) => {
		const settingsFrom = [...sourceSubNetworks.values()].find((network) => network.name === name)
		return {
			name,
			type: sourceSubNetworks.get([...sources.keys()][0] ?? '')?.type,
			settingsFrom: settingsFrom?.ref,
			sources: [...sources].map(([network, ids]) => landedSource({ params, network, ids })),
		}
	})

	const placedElsewhere = new Set([...landed.map(([id]) => id), ...leftOut])
	const staysOnDefault = new Set(
		[...own]
			.filter((id) => !placedElsewhere.has(id))
			.flatMap((id) => description.connectionNetworks.get(id) ?? []),
	)
	const emptiedNetworks = new Set(
		[...description.connectionNetworks.values()].filter((network) => !staysOnDefault.has(network)),
	)
	return {
		defaultLeaveOut: new Set([...description.leaveOut, ...placedElsewhere, ...emptiedNetworks]),
		existing,
		created,
	}
}

/** The connections `ids` of a source subnetwork landing together, everything else of the file left out. */
function landedSource(landing: {
	params: PlanConnectionLandingsParams
	network: string
	ids: ReadonlySet<string>
}): LandedSource {
	const { params, network, ids } = landing
	const { description, sourceSubNetworks } = params
	return {
		connections: ids,
		source: sourceSubNetworks.get(network)?.ref ?? { tagName: 'SubNetwork', id: network },
		leaveOut: new Set([
			...description.leaveOut,
			...[...description.connections].filter((connection) => !ids.has(connection)),
		]),
	}
}

/**
 * The first landing or left-out the placement cannot apply, else undefined. Pure: what the file's connections and
 * subnetworks and the project's subnetworks hold decides it, in the file's order of connections. A landing's key that is no own
 * connection, one both landed and left out, an `existing` that is no subnetwork of the project, a `create` named like
 * one it holds, a created name gathering subnetworks of different types (or named like a file subnetwork of another
 * type), and an access point left connected twice to one subnetwork, the default's landings included.
 */
export function findConnectionLandingRefusal(
	params: FindConnectionLandingRefusalParams,
): ConnectionLandingRefusal | undefined {
	const { connections, sourceSubNetworks, projectSubNetworks } = params
	const landings = params.connectionLandings ?? new Map()
	const leftOut = params.leftOut ?? new Set<string>()
	// the left-out holds other ids too (the specification's): only a landing's key must be a connection
	const unknown = [...landings.keys()].find((id) => !connections.has(id))
	if (unknown !== undefined) return { reason: 'not-a-connection', connection: { id: unknown } }
	const projectIds = new Set(projectSubNetworks.map(({ ref }) => ref.id))
	const projectNames = new Set(projectSubNetworks.map(({ name }) => name))
	for (const id of connections.keys()) {
		const landing = landings.get(id)
		const connection = { id }
		if (landing && leftOut.has(id)) return { reason: 'landed-and-left-out', connection }
		if (landing && 'existing' in landing && !projectIds.has(landing.existing.id)) {
			return { reason: 'not-a-subnetwork', connection, subNetwork: landing.existing }
		}
		if (landing && 'create' in landing && projectNames.has(landing.create.name)) {
			return { reason: 'name-taken', connection, subNetwork: { name: landing.create.name } }
		}
	}
	return (
		findTypeDifference({ connections, sourceSubNetworks, landings }) ??
		findAccessPointLandedTwice({ ...params, landings, leftOut })
	)
}

/** The project subnetwork a file subnetwork pairs with: by lineage (the file's uuid), else by name. */
export function pairedSubNetwork(params: PairedSubNetworkParams): ProjectSubNetwork | undefined {
	const { projectSubNetworks, source } = params
	if (!source) return undefined
	return (
		projectSubNetworks.find((held) => source.uuid !== undefined && held.lineage === source.uuid) ??
		projectSubNetworks.find((held) => held.name === source.name)
	)
}

/** A created name whose sources differ in `type`, or a file subnetwork of that name of another `type`. */
function findTypeDifference(params: {
	connections: FindConnectionLandingRefusalParams['connections']
	sourceSubNetworks: FindConnectionLandingRefusalParams['sourceSubNetworks']
	landings: ConnectionLandings
}): ConnectionLandingRefusal | undefined {
	const { connections, sourceSubNetworks, landings } = params
	const typesByName = new Map<string, Set<string>>()
	for (const [id, landing] of landings) {
		const network = connections.get(id)?.network
		if (!network || !('create' in landing)) continue
		const types = typesByName.get(landing.create.name) ?? new Set<string>()
		types.add(sourceSubNetworks.get(network)?.type ?? '')
		typesByName.set(landing.create.name, types)
	}
	for (const [name, types] of typesByName) {
		const named = [...sourceSubNetworks.values()].find((network) => network.name === name)
		if (named) types.add(named.type ?? '')
		if (types.size > 1) return { reason: 'types-differ', subNetwork: { name } }
	}
	return undefined
}

/** Where each connection of one access point ends: two ending in one subnetwork are refused. */
function findAccessPointLandedTwice(
	params: FindConnectionLandingRefusalParams & {
		landings: ConnectionLandings
		leftOut: ReadonlySet<string>
	},
): ConnectionLandingRefusal | undefined {
	const { connections, sourceSubNetworks, projectSubNetworks, landings, leftOut } = params
	const created = new Set(
		[...landings.values()].flatMap((landing) => ('create' in landing ? [landing.create.name] : [])),
	)
	// an update: the project's own connections of the IED already end where they are
	const held = params.heldConnections ?? []
	const heldEnds = new Set(held.map(({ apName, network }) => `${apName}\u0000project:${network}`))
	const ends = new Set<string>(heldEnds)
	for (const [id, { apName, network }] of connections) {
		if (leftOut.has(id)) continue
		const landing = landings.get(id)
		const source = sourceSubNetworks.get(network)
		// the connection the project holds takes what the file adds to it: it lands nowhere new
		const paired = pairedSubNetwork({ projectSubNetworks, source })
		if (paired && heldEnds.has(`${apName}\u0000project:${paired.ref.id}`)) continue
		// a moved connection (one connection of the access point on each side) is the project's own, whatever it lands on
		const moved =
			held.filter((own) => own.apName === apName).length === 1 &&
			[...connections.values()].filter((other) => other.apName === apName).length === 1
		if (moved) continue
		let end: { key: string; subNetwork: ConnectionLandingRefusal['subNetwork'] }
		if (landing && 'existing' in landing) {
			end = { key: `project:${landing.existing.id}`, subNetwork: landing.existing }
		} else if (landing) {
			end = { key: `created:${landing.create.name}`, subNetwork: { name: landing.create.name } }
		} else if (source && created.has(source.name)) {
			end = { key: `created:${source.name}`, subNetwork: { name: source.name } }
		} else {
			end = paired
				? { key: `project:${paired.ref.id}`, subNetwork: paired.ref }
				: { key: `source:${network}`, subNetwork: { name: source?.name ?? '' } }
		}
		const key = `${apName}\u0000${end.key}`
		if (ends.has(key)) {
			return { reason: 'access-point-landed-twice', connection: { id }, subNetwork: end.subNetwork }
		}
		ends.add(key)
	}
	return undefined
}

/** A moved connection: the project's, told with its subnetwork and the name the new version gives its own (when read). */
function movedConnection(params: {
	held: ProjectConnection
	source: SourceSubNetwork | undefined
}): UpdateConnectionKind {
	const { held, source } = params
	if (!source) return { kind: 'connected', project: held.id }
	return {
		kind: 'connected',
		project: held.id,
		moved: true,
		subNetwork: { tagName: 'SubNetwork', id: held.network },
		sourceSubNetwork: source.name,
	}
}

/**
 * What the update does with each of the IED's connections in the new version, by record id:
 *  - `connected`: the project connects its access point under the subnetwork its own pairs with (by lineage, else by
 *    name), or, the access point having one connection on each side, under any subnetwork (a moved connection, `moved`,
 *    with the project's subnetwork and the name the new version gives its own); the
 *    project's connection takes what the new version adds in it, and another connection of that access point is never
 *    merged into it;
 *  - `unconnected`: the project holds the access point, and no connection of it is that one (the access point is
 *    connected nowhere, or elsewhere): the connection is its own decision;
 *  - `added`: the project does not hold the access point yet: it is connected as the access point is added.
 * Pure.
 */
export function classifyUpdateConnections(
	params: ClassifyUpdateConnectionsParams,
): ReadonlyMap<string, UpdateConnectionKind> {
	const { sourceConnections, projectConnections, sourceSubNetworks, projectSubNetworks } = params
	function pairedNetwork(network: string): string | undefined {
		return pairedSubNetwork({ projectSubNetworks, source: sourceSubNetworks.get(network) })?.ref.id
	}
	const sourcesByAccessPoint = Map.groupBy(
		[...sourceConnections.values()].flatMap(({ accessPoint }) => accessPoint ?? []),
		(accessPoint) => accessPoint,
	)
	const kinds = new Map<string, UpdateConnectionKind>()
	for (const [id, { accessPoint, network }] of sourceConnections) {
		if (!accessPoint) {
			kinds.set(id, { kind: 'added' })
			continue
		}
		const own = projectConnections.filter((connection) => connection.accessPoint === accessPoint)
		const sameNetwork = own.find((connection) => connection.network === pairedNetwork(network))
		const moved = own.length === 1 && sourcesByAccessPoint.get(accessPoint)?.length === 1
		if (sameNetwork) {
			kinds.set(id, { kind: 'connected', project: sameNetwork.id })
			continue
		}
		const [held] = own
		kinds.set(
			id,
			moved && held
				? movedConnection({ held, source: sourceSubNetworks.get(network) })
				: { kind: 'unconnected' },
		)
	}
	return kinds
}
