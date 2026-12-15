import {
	ADDRESS_ANCESTOR_TAGS,
	CONNECTION_CONTROL_BLOCK_TAGS,
	CONTROL_BLOCK_REFERRER_TAGS,
} from './report-update-connections.constants'

import { toRef } from '@dialecte/core/helpers'

import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import { describeContribution } from '@/v2019C1/extensions/lifecycle/engine/contribute'
import { groupChanges } from '@/v2019C1/extensions/lifecycle/engine/group'
import {
	addDependency,
	addedNodes,
} from '@/v2019C1/extensions/lifecycle/engine/link-placement-dependencies'
import { indexRedirectedSourceUuids } from '@/v2019C1/extensions/lifecycle/engine/reference-match'
import { describeIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import {
	CONNECTION_VALUE_TAGS,
	CONTRIBUTED_CHILDREN,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication.constants'
import { readUpdateConnections } from '@/v2019C1/extensions/lifecycle/layers/ied/read-update-connections'
import { namedTargetsOf } from '@/v2019C1/extensions/reference/query/find/named-targets'
import { referrerTupleAddress } from '@/v2019C1/extensions/reference/query/ied-tuple/referrer-tuple-address'
import { targetTupleAddress } from '@/v2019C1/extensions/reference/query/ied-tuple/target-tuple-address'
import { tuplePairTargeting } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-pair-targeting'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	LinkConnectionDependenciesParams,
	ReportedAddedConnection,
	ReportedUpdateConnections,
	ReportUpdateConnectionsParams,
	SharedReads,
	SourcedDiffNode,
} from './report-ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TupleReferencePair } from '@/v2019C1/constants/reference-pairs.types'
import type {
	DecisionGroup,
	DiffNode,
	InstanceDiff,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { RedirectedSourceUuids } from '@/v2019C1/extensions/lifecycle/engine/reference-match.types'
import type { UpdateConnectionKind } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { IedCommunicationDescription } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * What the update of an IED reports of its connections in the new version of its file (see `classifyUpdateConnections`):
 * those of an access point the IED gains ride the IED's group (`companion`); those of an access point it holds that no
 * connection of its own matches are each a group of their own, accepted by default, unless the consumer left them out;
 * a connection the project already holds takes what the new version adds in it, and a landing or a left-out naming it
 * is told ignored. On the update of an IED from its own file (`placementIdentity: 'keep'`), an address value of a held
 * connection the file gives otherwise is a change of its own, and a held connection the file puts on another subnetwork
 * is told kept (`connection-subnetwork-kept`), nothing of it listed.
 */
export async function reportUpdateConnections(
	query: Core.Query<Config>,
	params: ReportUpdateConnectionsParams,
): Promise<ReportedUpdateConnections> {
	const {
		sourceQuery,
		iedRef,
		instance,
		connectionLandings,
		description,
		sourceSubNetworks,
		leftOut = new Set<string>(),
	} = params
	const kinds = await readUpdateConnections(query, {
		sourceQuery,
		sourceIedRef: iedRef,
		instanceRef: toRef(instance) as Scl.Ref<'IED'>,
		iedName: readAttribute({ record: instance, name: 'name' }) ?? '',
		redirectMappings: params.redirectMappings,
		matchKey: params.matchKey,
		description,
		sourceSubNetworks,
	})
	// read once, whatever the number of times the connections are described below
	let indexed: Promise<RedirectedSourceUuids> | undefined
	const shared: SharedReads = {
		...params,
		description,
		sourceSubNetworks,
		redirectedSourceUuids: function indexOnce() {
			indexed ??= indexRedirectedSourceUuids(query, params.redirectMappings)
			return indexed
		},
	}
	const unconnected = [...kinds].filter(([, { kind }]) => kind === 'unconnected').map(([id]) => id)
	const connectedIds = [...kinds].filter(([, { kind }]) => kind === 'connected').map(([id]) => id)
	const addedIds = [...kinds].filter(([, { kind }]) => kind === 'added').map(([id]) => id)
	const companion = await describeHiding(query, {
		params: shared,
		hidden: new Set([...leftOut, ...unconnected, ...addedIds, ...connectedIds]),
	})
	const ownGroups = []
	for (const id of unconnected.filter((connection) => !leftOut.has(connection))) {
		const others = [...description.connections].filter((connection) => connection !== id)
		const alone = await describeHiding(query, {
			params: shared,
			hidden: new Set([...leftOut, ...others]),
		})
		if (alone && alone.summary.added > 0) ownGroups.push(...groupChanges(alone.root))
	}
	const accessPoints = await readAccessPointsOfConnections(sourceQuery, { iedRef, ids: addedIds })
	const added: ReportedAddedConnection[] = []
	for (const id of addedIds.filter((connection) => !leftOut.has(connection))) {
		const others = [...description.connections].filter((connection) => connection !== id)
		const alone = await describeHiding(query, {
			params: shared,
			hidden: new Set([...leftOut, ...others]),
		})
		const accessPoint = accessPoints.get(id)
		if (alone && alone.summary.added > 0 && accessPoint) added.push({ accessPoint, diff: alone })
	}
	// the IED's own file: its address values are compared, and the project's subnetwork of a moved connection stays
	const ownFile = params.policy.placementIdentity === 'keep'
	const contributions: DiffNode[] = []
	for (const [id, kind] of kinds) {
		if (kind.kind !== 'connected' || (ownFile && kind.moved)) continue
		const node = await describeConnectedContribution(query, {
			params: shared,
			description,
			source: { tagName: 'ConnectedAP', id },
			target: { tagName: 'ConnectedAP', id: kind.project },
			rewrittenTexts: ownFile ? CONNECTION_VALUE_TAGS : undefined,
		})
		if (node) contributions.push(node)
	}
	const kept = ownFile ? [...kinds].flatMap(subNetworkKeptOf) : []
	const warnings = [...kinds].flatMap(function ignoredOf([id, kind]): ReportWarning[] {
		if (kind.kind !== 'connected') return []
		const options: Array<'landing' | 'left-out'> = [
			...(connectionLandings?.has(id) ? (['landing'] as const) : []),
			...(leftOut.has(id) ? (['left-out'] as const) : []),
		]
		return options.map(function ignoredOption(option): ReportWarning {
			return {
				code: 'connection-landing-ignored',
				connection: { tagName: 'ConnectedAP', id: kind.project },
				source: { tagName: 'ConnectedAP', id },
				option,
				reason: 'already-connected',
			}
		})
	})
	return { companion, ownGroups, added, contributions, warnings: [...warnings, ...kept] }
}

/** A held connection the new version moves to another subnetwork, told kept where the project has it. */
function subNetworkKeptOf([id, kind]: readonly [string, UpdateConnectionKind]): ReportWarning[] {
	if (kind.kind !== 'connected' || !kind.moved) return []
	return [
		{
			code: 'connection-subnetwork-kept',
			connection: { tagName: 'ConnectedAP', id: kind.project },
			subNetwork: kind.subNetwork,
			source: { tagName: 'ConnectedAP', id },
			sourceSubNetwork: kind.sourceSubNetwork,
		},
	]
}

/** What the update's Communication adds for the IED, `hidden` connections (source record ids) not listed. */
function describeHiding(
	query: Core.Query<Config>,
	params: { params: SharedReads; hidden: ReadonlySet<string> },
): Promise<InstanceDiff | undefined> {
	const { params: asked, hidden } = params
	return describeIedCommunication(query, {
		sourceQuery: asked.sourceQuery,
		iedRef: asked.iedRef,
		anchor: asked.anchor,
		matchKey: asked.matchKey,
		diffPolicy: asked.diffPolicy,
		placeholderLineages: asked.placeholderLineages,
		redirectMappings: asked.redirectMappings,
		redirectedSourceUuids: asked.redirectedSourceUuids,
		description: asked.description,
		sourceSubNetworks: asked.sourceSubNetworks,
		connectionLandings: asked.connectionLandings,
		leftOut: hidden,
	})
}

/** The record id of the source access point each of the connections connects. */
async function readAccessPointsOfConnections(
	sourceQuery: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'>; ids: readonly string[] },
): Promise<Map<string, string>> {
	if (params.ids.length === 0) return new Map()
	const accessPoints = (await sourceQuery.getRecordsByTagName('AccessPoint')).filter(
		(record) => record.parent?.id === params.iedRef.id,
	)
	const idByName = new Map(
		accessPoints.map((record) => [readAttribute({ record, name: 'name' }), record.id]),
	)
	const wanted = new Set(params.ids)
	const connections = (await sourceQuery.getRecordsByTagName('ConnectedAP')).filter((record) =>
		wanted.has(record.id),
	)
	return new Map(
		connections.flatMap((record) => {
			const accessPoint = idByName.get(readAttribute({ record, name: 'apName' }))
			return accessPoint ? [[record.id, accessPoint] as const] : []
		}),
	)
}

/**
 * What the new version adds in a connection the project already holds, listed where it is written: the project's
 * `Communication`, its subnetwork and the connection, unchanged, with what the connection gains and, given
 * `rewrittenTexts`, the values it changes.
 */
async function describeConnectedContribution(
	query: Core.Query<Config>,
	params: {
		params: SharedReads
		description: IedCommunicationDescription
		source: Scl.Ref<'ConnectedAP'>
		target: Scl.Ref<'ConnectedAP'>
		rewrittenTexts: ReadonlyMap<string, ReadonlySet<string>> | undefined
	},
): Promise<DiffNode | undefined> {
	const { params: asked, description, source, target } = params
	const redirectedSourceUuids = await asked.redirectedSourceUuids()
	const pair = await describeContribution(query, {
		sourceQuery: asked.sourceQuery,
		source,
		target,
		scope: description.scope,
		matchKey: asked.matchKey,
		contributedChildren: CONTRIBUTED_CHILDREN,
		placeholderLineages: asked.placeholderLineages,
		redirectMappings: asked.redirectMappings,
		redirectedSourceUuids,
		rewrittenTexts: params.rewrittenTexts,
		landsRoot: false,
	})
	// a value changed is listed only when the caller compares values (the IED's own file)
	const changed = pair.summary.added > 0 || (params.rewrittenTexts && pair.summary.modified > 0)
	if (!changed) return undefined
	const connection = await query.getRecord(target)
	const network = connection?.parent ? await query.getRecord(connection.parent) : undefined
	if (!network?.parent) return undefined
	const subNetwork: DiffNode = {
		change: 'unchanged',
		tagName: 'SubNetwork',
		instanceRef: toRef(network),
		children: [pair.root],
	}
	return {
		change: 'unchanged',
		tagName: 'Communication',
		instanceRef: network.parent,
		children: [subNetwork],
	}
}

/**
 * A `GSE` or an `SMV` the new version adds in a connection the project holds depends on the group adding the control
 * block it names: by its `cbUuid`, else by its `ldInst` and `cbName` within the IED (the registry's tuple pair). The
 * control block is an added one of any group of the instance. Reads the source only when such a referrer and such a
 * control block are both added.
 */
export async function linkConnectionDependencies(
	params: LinkConnectionDependenciesParams,
): Promise<void> {
	const { sourceQuery, iedRef, groups, contributions } = params
	const contributed = new Set(contributions.flatMap(addedSourceIds))
	const referrers = addedOfGroups({
		groups: groups.filter(({ primary }) => contributed.has(primary.sourceRef?.id ?? '')),
		tagNames: CONTROL_BLOCK_REFERRER_TAGS,
	})
	if (referrers.length === 0) return
	const candidates = addedOfGroups({ groups, tagNames: CONNECTION_CONTROL_BLOCK_TAGS })
	if (candidates.length === 0) return
	const nodeRefs = [...referrers, ...candidates].map(
		({ node }) => toRef(node.sourceRef) as Scl.Ref<Scl.ElementsOf>,
	)
	const records = await readWithAncestors(sourceQuery, { refs: [iedRef, ...nodeRefs] })
	const ied = records.get(iedRef.id)
	const candidateRecords = candidates.flatMap(function recordOf(candidate) {
		const record = records.get(candidate.node.sourceRef.id)
		return record ? [{ ...candidate, record }] : []
	})
	for (const referrer of referrers) {
		const record = records.get(referrer.node.sourceRef.id)
		if (!record) continue
		const named = new Set(
			namedTargetsOf(record)
				.filter(({ target }) => target.some((tag) => CONNECTION_CONTROL_BLOCK_TAGS.has(tag)))
				.map(({ uuid }) => uuid),
		)
		const addresses = new Set(
			named.size > 0
				? []
				: controlBlockPairOf(record.tagName).flatMap(function addressOf(pair) {
						const address = referrerTupleAddress({
							pair,
							record,
							ancestry: ancestryOf({ record, records }),
						})
						return address ? [address] : []
					}),
		)
		for (const candidate of candidateRecords) {
			if (candidate.group === referrer.group) continue
			const uuid = readAttribute({ record: candidate.record, name: 'uuid', defaults: 'none' })
			const address = targetTupleAddress({
				record: candidate.record,
				ancestry: [...(ied ? [ied] : []), ...ancestryOf({ record: candidate.record, records })],
			})
			if ((uuid && named.has(uuid)) || (address && addresses.has(address))) {
				addDependency({ group: referrer.group, dependency: candidate.group })
			}
		}
	}
}

/** The added nodes of the given tags in the groups, each with its group. */
function addedOfGroups(params: {
	groups: readonly DecisionGroup[]
	tagNames: ReadonlySet<string>
}): { node: SourcedDiffNode; group: DecisionGroup }[] {
	return params.groups.flatMap((group) =>
		[...addedNodes(group)]
			.filter(hasSourceRef)
			.filter((node) => params.tagNames.has(node.tagName))
			.map((node) => ({ node, group })),
	)
}

function hasSourceRef(node: DiffNode): node is SourcedDiffNode {
	return node.sourceRef?.id !== undefined
}

/** The tuple pair of a referrer tag that names a control block, as a list (none for a tag with no such pair). */
function controlBlockPairOf(tagName: string): TupleReferencePair[] {
	const pairs = (TUPLE_REFERENCE_PAIRS[tagName as keyof typeof TUPLE_REFERENCE_PAIRS] ??
		[]) as readonly TupleReferencePair[]
	const pair = tuplePairTargeting({ pairs, kind: 'cb' })
	return pair ? [pair] : []
}

/** The record's ancestors read, outermost first. */
function ancestryOf(params: {
	record: AnyTrackedRecord
	records: ReadonlyMap<string, AnyTrackedRecord>
}): AnyTrackedRecord[] {
	const ancestry: AnyTrackedRecord[] = []
	let parent = params.record.parent ? params.records.get(params.record.parent.id) : undefined
	while (parent) {
		ancestry.unshift(parent)
		parent = parent.parent ? params.records.get(parent.parent.id) : undefined
	}
	return ancestry
}

/**
 * The records of `refs`, with their ancestors up to the connection or the logical device: one batched read of the
 * refs, then one for each level of parents.
 */
async function readWithAncestors(
	sourceQuery: Core.Query<Config>,
	params: { refs: readonly Scl.Ref<Scl.ElementsOf>[] },
): Promise<Map<string, AnyTrackedRecord>> {
	const records = new Map<string, AnyTrackedRecord>()
	let pending: readonly Scl.Ref<Scl.ElementsOf>[] = params.refs
	while (pending.length > 0) {
		// dialecte-allow query-in-loop: one batched read for each level of parents (a connection, a logical device: three at most)
		const read = await sourceQuery.any.getRecords([
			...new Map(pending.map((ref) => [ref.id, ref])).values(),
		])
		const found = read.filter((record): record is AnyTrackedRecord => Boolean(record))
		for (const record of found) records.set(record.id, record)
		pending = found.flatMap((record) =>
			record.parent &&
			!ADDRESS_ANCESTOR_TAGS.has(record.tagName) &&
			record.tagName !== 'IED' &&
			!records.has(record.parent.id)
				? [toRef(record.parent) as Scl.Ref<Scl.ElementsOf>]
				: [],
		)
	}
	return records
}

/** The source record ids of the added nodes of a tree. */
function addedSourceIds(node: DiffNode): string[] {
	const own = node.change === 'added' && node.sourceRef?.id ? [node.sourceRef.id] : []
	return [...own, ...node.children.flatMap(addedSourceIds)]
}
