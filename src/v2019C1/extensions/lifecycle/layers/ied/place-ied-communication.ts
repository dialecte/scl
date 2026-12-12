import { findConnectionLandingRefusal, planConnectionLandings } from './connection-landings'
import { CONTRIBUTED_CHILDREN } from './place-ied-communication.constants'
import { readIedCommunication } from './read-ied-communication'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { contribute, describeContribution } from '@/v2019C1/extensions/lifecycle/engine/contribute'
import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	CreatedLanding,
	LandedSource,
	ProjectSubNetwork,
	SourceSubNetwork,
} from './connection-landings.types'
import type {
	DescribeIedCommunicationParams,
	DescribeLandingsParams,
	AssertConnectionLandingsParams,
	IedCommunicationParams,
	PlaceCreatedSubNetworkParams,
	ReadCommunicationOfParams,
} from './place-ied-communication.types'
import type { IedCommunicationDescription } from './read-ied-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ContributeResult } from '@/v2019C1/extensions/lifecycle/engine/contribute.types'
import type {
	DiffNode,
	InstanceDiff,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { WrittenAttributes } from '@/v2019C1/extensions/lifecycle/transplant/transaction/primitives/clone-tree.types'
import type * as Core from '@dialecte/core'

/**
 * Pour the Communication part of a placed IED into the project's Communication (the source's copied when the project
 * has none): its access points' `ConnectedAP`s, each under the project's `SubNetwork` carrying its subnetwork's uuid as lineage,
 * else of its name, or under that subnetwork added. What the source holds for other IEDs is not written. What it adds
 * keeps the source's identity: the caller finalizes it with the IED, through the mappings returned.
 */
export async function placeIedCommunication(
	tx: Core.Transaction<Config>,
	params: IedCommunicationParams,
): Promise<ContributeResult> {
	const { sourceQuery, iedRef, anchor } = params
	const description = params.description ?? (await readCommunicationOf(sourceQuery, { iedRef }))
	const [communication] = description.satelliteRefs
	if (!communication) return { cloneMappings: [], redirectMappings: [] }
	const attributes = writtenConnectionAttributes({
		connections: description.connections,
		placement: params,
	})
	const sourceSubNetworks =
		params.sourceSubNetworks ?? (await readSourceSubNetworks(sourceQuery, { communication }))
	const planned = planConnectionLandings({
		description,
		sourceSubNetworks,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
	})
	const leaveOut = planned?.defaultLeaveOut ?? description.leaveOut
	const root = await tx.getRecord(anchor)
	const held = root?.children.find((child) => child.tagName === 'Communication')
	// a project with no Communication, and every connection of the IED left out: nothing to write
	if (!held && !planned?.created.length && everyConnectionLeftOut({ description, leaveOut })) {
		return { cloneMappings: [], redirectMappings: [] }
	}
	// a project with no Communication takes the source's, holding only what the IED is on
	if (!held && !planned?.created.length) {
		const placed = await deep(tx, {
			sourceQuery,
			ref: communication,
			targetParent: anchor,
			withTypes: false,
			leaveOut,
			attributes,
		})
		return { cloneMappings: placed.cloneMappings, redirectMappings: [] }
	}
	const results: ContributeResult[] = []
	let target = held ? (toRef(held) as Scl.Ref<'Communication'>) : undefined
	// a landing that adds a subnetwork to a project with no Communication: the source's shell, with no subnetwork
	if (!target) {
		const shell = await deep(tx, {
			sourceQuery,
			ref: communication,
			targetParent: anchor,
			withTypes: false,
			leaveOut: new Set([...description.leaveOut, ...sourceSubNetworks.keys()]),
			attributes,
		})
		results.push({ cloneMappings: shell.cloneMappings, redirectMappings: [] })
		target = toRef(shell.record) as Scl.Ref<'Communication'>
	}
	const contribution = {
		sourceQuery,
		scope: description.scope,
		matchKey: params.matchKey,
		contributedChildren: CONTRIBUTED_CHILDREN,
		placeholderLineages: params.placeholderLineages,
		redirectMappings: params.redirectMappings,
		writtenAttributes: attributes,
		sourceIsProject: params.copySource !== undefined,
		sameDocument: params.copySource === 'same-document',
	}
	// the subnetworks the placement adds come first, so the default finds them by name and its connections join them
	for (const created of planned?.created ?? []) {
		const placed = await placeCreatedSubNetwork(tx, {
			created,
			communication: target,
			description,
			contribution,
		})
		results.push(...placed)
	}
	for (const landing of planned?.existing ?? []) {
		const landed = await contribute(tx, {
			...contribution,
			source: landing.source,
			target: landing.target,
			leftOut: landing.leaveOut,
			landsRoot: false,
		})
		results.push(landed)
	}
	const byDefault = await contribute(tx, {
		...contribution,
		source: communication,
		target,
		leftOut: leaveOut,
	})
	results.push(byDefault)
	return {
		cloneMappings: results.flatMap((result) => result.cloneMappings),
		redirectMappings: results.flatMap((result) => result.redirectMappings),
	}
}

/**
 * The subnetwork a landing adds, then the connections landed on it: a copy of the source subnetwork of its name (its
 * settings and lineage kept), else a bare one carrying the name and the `type` of the connections' source.
 */
async function placeCreatedSubNetwork(
	tx: Core.Transaction<Config>,
	params: PlaceCreatedSubNetworkParams,
): Promise<ContributeResult[]> {
	const { created, communication, contribution } = params
	const results: ContributeResult[] = []
	const copied = created.sources.find(({ source }) => source.id === created.settingsFrom?.id)
	let target: Scl.Ref<'SubNetwork'>
	if (created.settingsFrom) {
		const leaveOut = new Set(copied?.leaveOut ?? params.description.leaveOut)
		// a subnetwork none of whose connections is the IED's is left out of the default, but is what the copy is made of
		leaveOut.delete(created.settingsFrom.id)
		if (!copied) for (const id of params.description.connections) leaveOut.add(id)
		const placed = await deep(tx, {
			sourceQuery: contribution.sourceQuery,
			ref: created.settingsFrom,
			targetParent: communication,
			withTypes: false,
			leaveOut,
			attributes: contribution.writtenAttributes,
		})
		results.push({ cloneMappings: placed.cloneMappings, redirectMappings: [] })
		target = toRef(placed.record) as Scl.Ref<'SubNetwork'>
	} else {
		const added = await tx.addChild(communication, {
			tagName: 'SubNetwork',
			attributes: { name: created.name, ...(created.type ? { type: created.type } : {}) },
		})
		target = toRef(added) as Scl.Ref<'SubNetwork'>
	}
	for (const landed of created.sources) {
		if (landed === copied) continue
		const contributed = await contribute(tx, {
			...contribution,
			source: landed.source,
			target,
			leftOut: landed.leaveOut,
			landsRoot: false,
		})
		results.push(contributed)
	}
	return results
}

/**
 * Refuse, before anything is written, a connection landing or left-out the placement cannot apply
 * (`CONNECTION_LANDING_REFUSED`, naming the first one in the file's order). Nothing is read when none is given.
 */
export async function assertConnectionLandings(
	tx: Core.Query<Config>,
	params: AssertConnectionLandingsParams,
): Promise<void> {
	const { sourceQuery, iedRef, anchor, matchKey } = params
	if (!params.connectionLandings?.size && !params.leftOut?.size) return
	const description = await readCommunicationOf(sourceQuery, { iedRef })
	const [communication] = description.satelliteRefs
	const sourceSubNetworks = communication
		? await readSourceSubNetworks(sourceQuery, { communication })
		: new Map<string, SourceSubNetwork>()
	const records = await sourceQuery.getRecordsByTagName('ConnectedAP')
	const connections = new Map(
		records
			.filter((record) => description.connections.has(record.id))
			.map((record) => [
				record.id,
				{ apName: readAttributes({ record }).apName ?? '', network: record.parent?.id ?? '' },
			]),
	)
	const root = await tx.getRecord(anchor)
	const held = root?.children.find((child) => child.tagName === 'Communication')
	const projectSubNetworks = await readProjectSubNetworks(tx, { communication: held?.id, matchKey })
	const heldConnections = params.instanceRef
		? await readHeldConnections(tx, { instanceRef: params.instanceRef })
		: undefined
	const refusal = findConnectionLandingRefusal({
		heldConnections,
		connections,
		sourceSubNetworks,
		projectSubNetworks,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
	})
	if (!refusal) return
	throwDialecteError(SCL_ERRORS.CONNECTION_LANDING_REFUSED, {
		meta: refusal,
		detail: `${params.operation}: ${refusal.reason}`,
	})
}

/** The connections the project holds for its IED: the access point each names and the subnetwork it is under. */
async function readHeldConnections(
	tx: Core.Query<Config>,
	params: { instanceRef: Scl.Ref<'IED'> },
): Promise<{ apName: string; network: string }[]> {
	const { name: iedName } = await tx.getAttributes(params.instanceRef)
	const records = await tx.getRecordsByTagName('ConnectedAP')
	return records
		.filter((record) => readAttributes({ record }).iedName === iedName)
		.map((record) => ({
			apName: readAttributes({ record }).apName ?? '',
			network: record.parent?.id ?? '',
		}))
}

/**
 * The `connection-landing-type-differs` warnings of a placement: one per connection landed on a subnetwork the project
 * holds whose `type` is not the type of the file's subnetwork it comes from. Nothing when none is landed.
 */
export async function describeConnectionLandingWarnings(
	query: Core.Query<Config>,
	params: Omit<AssertConnectionLandingsParams, 'operation'>,
): Promise<ReportWarning[]> {
	const { sourceQuery, iedRef, anchor, matchKey } = params
	if (!params.connectionLandings?.size) return []
	const description = await readCommunicationOf(sourceQuery, { iedRef })
	const [communication] = description.satelliteRefs
	if (!communication) return []
	const sourceSubNetworks = await readSourceSubNetworks(sourceQuery, { communication })
	const planned = planConnectionLandings({
		description,
		sourceSubNetworks,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
	})
	if (!planned?.existing.length) return []
	const root = await query.getRecord(anchor)
	const held = root?.children.find((child) => child.tagName === 'Communication')
	const projectSubNetworks = await readProjectSubNetworks(query, {
		communication: held?.id,
		matchKey,
	})
	return planned.existing.flatMap(function warnOfLanding(landing) {
		const sourceType = sourceSubNetworks.get(landing.source.id)?.type
		const landingType = projectSubNetworks.find(({ ref }) => ref.id === landing.target.id)?.type
		if (sourceType === landingType) return []
		return [...landing.connections].map((id): ReportWarning => ({
			code: 'connection-landing-type-differs',
			connection: { tagName: 'ConnectedAP', id },
			subNetwork: { tagName: 'SubNetwork', id: landing.target.id },
			sourceType,
			landingType,
		}))
	})
}

/** Whether the placement leaves out every connection of the IED: no Communication is then written for it. */
function everyConnectionLeftOut(params: {
	description: IedCommunicationDescription
	leaveOut: ReadonlySet<string>
}): boolean {
	return [...params.description.connections].every((id) => params.leaveOut.has(id))
}

/** The subnetworks of the project's Communication, with the lineage the placement pairs them by. */
async function readProjectSubNetworks(
	tx: Core.Query<Config>,
	params: { communication: string | undefined; matchKey: MatchKey },
): Promise<ProjectSubNetwork[]> {
	if (!params.communication) return []
	const records = await tx.getRecordsByTagName('SubNetwork')
	return records
		.filter((record) => record.parent?.id === params.communication)
		.map(function describeSubNetwork(record) {
			const attributes = readAttributes({ record })
			return {
				ref: toRef(record) as Scl.Ref<'SubNetwork'>,
				name: attributes.name ?? '',
				type: attributes.type || undefined,
				lineage: attributes[params.matchKey] || undefined,
			}
		})
}

/** The subnetworks of the source Communication, by record id, with their name and `type`. */
export async function readSourceSubNetworks(
	sourceQuery: Core.Query<Config>,
	params: { communication: Scl.Ref<Scl.ElementsOf> },
): Promise<ReadonlyMap<string, SourceSubNetwork>> {
	const records = await sourceQuery.getRecordsByTagName('SubNetwork')
	return new Map(
		records
			.filter((record) => record.parent?.id === params.communication.id)
			.map(function describeSubNetwork(record) {
				const { name, type, uuid } = readAttributes({ record })
				return [
					record.id,
					{
						ref: toRef(record) as Scl.Ref<'SubNetwork'>,
						name,
						type: type || undefined,
						uuid: uuid || undefined,
					},
				] as const
			}),
	)
}

/**
 * What {@link placeIedCommunication} writes, as a report lists it: the source Communication compared with the
 * project's, only what it adds listed; all of it added when the project has none. Nothing for a source whose IED is on
 * no subnetwork.
 */
export async function describeIedCommunication(
	query: Core.Query<Config>,
	params: DescribeIedCommunicationParams,
): Promise<InstanceDiff | undefined> {
	const { sourceQuery, iedRef, anchor } = params
	const description = params.description ?? (await readCommunicationOf(sourceQuery, { iedRef }))
	const [communication] = description.satelliteRefs
	if (!communication) return undefined
	const sourceSubNetworks =
		params.sourceSubNetworks ?? (await readSourceSubNetworks(sourceQuery, { communication }))
	const planned = planConnectionLandings({
		description,
		sourceSubNetworks,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
	})
	const leftOut = planned?.defaultLeaveOut ?? description.leaveOut
	const root = await query.getRecord(anchor)
	const target = root?.children.find((child) => child.tagName === 'Communication')
	if (
		!target &&
		!planned?.created.length &&
		everyConnectionLeftOut({ description, leaveOut: leftOut })
	) {
		return undefined
	}
	const contribution = {
		sourceQuery,
		scope: description.scope,
		matchKey: params.matchKey,
		contributedChildren: CONTRIBUTED_CHILDREN,
		placeholderLineages: params.placeholderLineages,
		redirectMappings: params.redirectMappings,
		redirectedSourceUuids: await params.redirectedSourceUuids?.(),
		sourceIsProject: params.copySource !== undefined,
		sameDocument: params.copySource === 'same-document',
	}
	const byDefault = target
		? await describeContribution(query, {
				...contribution,
				source: communication,
				target: toRef(target) as Scl.Ref<'Communication'>,
				leftOut,
			})
		: await diff({
				sourceQuery,
				targetQuery: query,
				sourceRootRef: communication,
				diffPolicy: params.diffPolicy,
				notSelected: leftOut,
				placeholderLineages: params.placeholderLineages,
				redirectMappings: params.redirectMappings,
				redirectedSourceUuids: contribution.redirectedSourceUuids,
			})
	if (!planned) return byDefault
	return describeLandings(query, { params, planned, description, byDefault, contribution })
}

/**
 * The default part of the report with the landings folded in, in the order the placement writes them: the subnetworks
 * it adds first (a copy of the file's subnetwork of their name, else a bare one named as landed), then what the default
 * leaves, then each subnetwork the project holds that connections are landed on (its node in the default part gaining
 * them, else listed beside it).
 */
async function describeLandings(
	query: Core.Query<Config>,
	params: DescribeLandingsParams,
): Promise<InstanceDiff> {
	const { planned, byDefault, contribution } = params
	let rest = byDefault.root.children
	const createdNodes: DiffNode[] = []
	for (const created of planned.created) {
		const settingsId = created.settingsFrom?.id
		const merged = settingsId
			? rest.find((node) => node.change === 'added' && node.sourceRef?.id === settingsId)
			: undefined
		rest = rest.filter((node) => node !== merged)
		const createdNode = await describeCreated(query, { ...params, created, merged })
		createdNodes.push(createdNode)
	}
	for (const landing of planned.existing) {
		const pair = await describeContribution(query, {
			...contribution,
			source: landing.source,
			target: landing.target,
			leftOut: landing.leaveOut,
		})
		const held = rest.find((node) => node.instanceRef?.id === landing.target.id)
		rest = held
			? rest.map((node) =>
					node === held ? { ...node, children: [...node.children, ...pair.root.children] } : node,
				)
			: [...rest, pair.root]
	}
	const root = { ...byDefault.root, children: [...createdNodes, ...rest] }
	return { ...byDefault, root, summary: { ...byDefault.summary, added: countAdded(root) } }
}

/** The node of a subnetwork the placement adds, with the connections landed on it and those the default leaves in it. */
async function describeCreated(
	query: Core.Query<Config>,
	params: DescribeLandingsParams & { created: CreatedLanding; merged: DiffNode | undefined },
): Promise<DiffNode> {
	const { created, merged, description, params: placement, contribution } = params
	const { sourceQuery } = contribution
	const whole = describeWhole.bind(undefined, query, { sourceQuery, placement })
	const copied = created.sources.find(({ source }) => source.id === created.settingsFrom?.id)
	let node: DiffNode
	if (created.settingsFrom) {
		const leaveOut = new Set(copied?.leaveOut ?? description.leaveOut)
		leaveOut.delete(created.settingsFrom.id)
		if (!copied) for (const id of description.connections) leaveOut.add(id)
		const copy = await whole({
			landed: { source: created.settingsFrom, leaveOut, connections: new Set() },
		})
		node = merged
			? { ...merged, children: [...merged.children, ...connectionsOf(copy.root)] }
			: copy.root
	} else {
		const [first] = created.sources
		const record = first ? await sourceQuery.getRecord(first.source) : undefined
		if (!first || !record) throw new Error('a landing adds a subnetwork of no source')
		const settings = new Set(
			record.children.filter((child) => child.tagName !== 'ConnectedAP').map((child) => child.id),
		)
		const bare = await whole({ landed: first, hidden: settings })
		const { name, type } = readAttributes({ record })
		const changes = [
			{ name: 'name', before: name, after: created.name },
			...(created.type !== undefined && created.type !== type
				? [{ name: 'type', before: type, after: created.type }]
				: []),
		]
		node = { ...bare.root, attributeChanges: changes }
	}
	for (const landed of created.sources) {
		if (landed === copied || landed === created.sources[0]) continue
		const other = await whole({ landed })
		node = { ...node, children: [...node.children, ...connectionsOf(other.root)] }
	}
	return node
}

/** One source subnetwork listed as the placement adds it whole, what the landing leaves out (and `hidden`) not listed. */
function describeWhole(
	query: Core.Query<Config>,
	shared: { sourceQuery: Core.Query<Config>; placement: DescribeIedCommunicationParams },
	params: { landed: LandedSource; hidden?: ReadonlySet<string> },
): Promise<InstanceDiff> {
	const { sourceQuery, placement } = shared
	const { landed, hidden = new Set<string>() } = params
	return diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: landed.source,
		diffPolicy: placement.diffPolicy,
		notSelected: new Set([...landed.leaveOut, ...hidden]),
		placeholderLineages: placement.placeholderLineages,
		redirectMappings: placement.redirectMappings,
	})
}

/** The connections a subnetwork node lists. */
function connectionsOf(node: DiffNode): DiffNode[] {
	return node.children.filter((child) => child.tagName === 'ConnectedAP')
}

/** How many nodes of a tree are added. */
function countAdded(node: DiffNode): number {
	return (
		(node.change === 'added' ? 1 : 0) +
		node.children.reduce((sum, child) => sum + countAdded(child), 0)
	)
}

/**
 * What each connection of the IED is written with over the source's: it names the IED as placed, so it never names, even
 * for a moment, another IED of its name; a copy's connection is written with an empty `apUuid` in place of the source's, so it is
 * never taken for the one of the same access point (the caller binds it to the copy's access point once placed,
 * after the clone's identity is finalized: the empty value is filled, never left in the document).
 */
function writtenConnectionAttributes(params: {
	connections: ReadonlySet<string>
	placement: IedCommunicationParams
}): WrittenAttributes | undefined {
	const { connections, placement } = params
	const written = {
		...(placement.iedName ? { iedName: placement.iedName } : {}),
		...(placement.copySource ? { apUuid: '' } : {}),
	}
	if (Object.keys(written).length === 0) return undefined
	return new Map([...connections].map((id) => [id, written] as const))
}

/** The Communication slice of the source IED, by its name. */
export async function readCommunicationOf(
	sourceQuery: Core.Query<Config>,
	params: ReadCommunicationOfParams,
): Promise<IedCommunicationDescription> {
	const { name } = await sourceQuery.getAttributes(params.iedRef)
	return readIedCommunication(sourceQuery, { iedRef: params.iedRef, iedName: name ?? '' })
}
