import { CONF_REV_CONTROL_TAGS } from './bump-data-set-conf-revs.constants'
import {
	IMPACT_BY_CHANGE,
	LEAVING_CHANGES,
	RENAME_FOLLOWING_REFERRERS,
	MOVE_FOLLOWING_REFERRERS,
	MOVE_FOLLOWING_TARGETS,
	SUBSCRIBED_INPUT_TAG,
} from './other-ied-impacts.constants'

import { toRawRecord, toRef } from '@dialecte/core/helpers'

import { UNALLOCATED_IED_NAME } from '@/v2019C1/constants/naming'
import { isFixed } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { getPathSegment } from '@/v2019C1/extensions/reference/query/build/path-segment'
import { TUPLE_TARGET_KINDS } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.constants'
import { readAttribute } from '@/v2019C1/helpers'
import { readAncestries } from '@/v2019C1/hooks/before-commit/tuple-names'
import { cascadeWriteOf, readGuardedIedReasons } from '@/v2019C1/hooks/shared/fixed-ied-writes'
import { FIXED_IED_REASON } from '@/v2019C1/hooks/shared/fixed-ied-writes.constants'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { CONTROL_BLOCK_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/shared/input-source.constants'

import type {
	Candidate,
	DataSetEntry,
	IedReader,
	MovedOutsideParams,
	OwningIed,
	OwningIedsParams,
	ListOtherIedImpactsParams,
	OtherIedImpacts,
	Subscription,
} from './other-ied-impacts.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionGroup,
	DiffNode,
	DiffReport,
	OtherIedImpact,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * What accepting the groups of an IED update's report would change in another IED, listed before the decision. Read
 * from what the report already lists, once the removal side effects are written:
 *  - a reference of another IED the update deletes or clears with what it removes (`sideEffects`, and the references
 *    waiting for a decision because they name data the update deletes);
 *  - an input of another IED subscribed, through a control block of the updated IED, to data a data set entry the
 *    update removes sends, or one the template no longer holds that the project keeps unless its removal is accepted:
 *    its control block cleared (`cleared`, see `clearLostSubscriptions`);
 *  - a reference of another IED naming by uuid an element the update renames, or one below it: the names it gives
 *    follow the rename (`renamed`).
 * Each is listed once, with the group bringing it (`impacts`); those groups wait for a decision (`decidingGroupIds`).
 * Reads: the updated IED's tree, the records listed, their
 * ancestries a level at a time, and the inputs and control blocks only when an entry goes.
 */
export async function readOtherIedImpacts(
	query: Core.Query<Config>,
	params: {
		report: DiffReport
		/** The guard's reads of the report (absent: one set for this read). */
		guard?: GuardReads
	},
): Promise<OtherIedImpacts> {
	const none: OtherIedImpacts = { impacts: [], decidingGroupIds: new Set() }
	// one set of the guard's reads for the impacts and the IED section they look up
	const guard = params.guard ?? createGuardReads(query)
	const instanceRef = params.report.instances[0]?.rootRef
	if (!instanceRef || instanceRef.tagName !== 'IED') return none
	const instanceTree = await query.any.getTree(instanceRef as Scl.Ref<'IED'>)
	if (!instanceTree) return none
	const inside = new Set(flatten(instanceTree).map((node) => node.id))
	const groups = allGroups(params.report)
	const references = referenceCandidates({ groups, inside })
	const deleted = new Set(
		references.flatMap((candidate) =>
			candidate.effect === 'deleted' ? [candidate.element.id] : [],
		),
	)
	const candidates = [
		...references,
		...(await lostSubscriptionCandidates(query, { groups, instanceTree, deleted })),
		...(await renamedCandidates(query, { groups, inside, instanceTree })),
	]
	if (candidates.length === 0) return none
	const found = await query.any.getRecords(candidates.map((candidate) => candidate.element))
	const iedOf = await owningIeds(query, {
		records: found.flatMap((record) => (record ? [toRawRecord(record) as AnyRawRecord] : [])),
		updated: readAttribute({ record: instanceTree, name: 'name', defaults: 'none' }),
		ieds: guard.ieds,
	})
	const reasons = await readGuardedIedReasons(query, {
		operations: candidateWritesOf({ candidates, found }),
		guard,
	})
	const listed = new Map<string, OtherIedImpact>()
	for (const candidate of candidates) {
		const ied = iedOf.get(candidate.element.id)
		// an element is listed once per group bringing the change
		const key = `${candidate.element.id}|${candidate.groupId}`
		if (!ied || listed.has(key)) continue
		// an element of an IED with the fix engineering right, or one of a received dataflow IED the project may not
		// write so, is left as it is: listed, no decision waits on it
		const kept = ied.fixed ? FIXED_IED_REASON : reasons.get(candidate.element.id)
		listed.set(key, {
			ied: ied.name,
			...(ied.ref ? { iedRef: ied.ref } : {}),
			...candidate,
			...(kept ? { kept } : {}),
		})
	}
	const impacts = [...listed.values()]
	const deciding = impacts.filter((impact) => !impact.kept)
	return { impacts, decidingGroupIds: new Set(deciding.map((impact) => impact.groupId)) }
}

/**
 * What an IED update would change in another IED is listed before the decision, the groups bringing it waiting for one
 * (a group already waiting keeps its reason). An ssd update reads it per IED copy it cascades to: each instance on its
 * own, the groups it holds the only ones.
 */
export async function listOtherIedImpacts(
	query: Core.Query<Config>,
	params: ListOtherIedImpactsParams,
): Promise<OtherIedImpact[]> {
	const { report, verb } = params
	// one set of the guard's reads for every instance listed
	const guard = params.guard ?? createGuardReads(query)
	const listed: OtherIedImpact[] = []
	const impactReports =
		verb === 'ied'
			? [report]
			: verb === 'ssd'
				? report.instances.map((instance) => ({ ...report, instances: [instance] }))
				: []
	for (const impactReport of impactReports) {
		const { impacts, decidingGroupIds } = await readOtherIedImpacts(query, {
			report: impactReport,
			guard,
		})
		for (const group of allGroups(impactReport)) {
			if (!decidingGroupIds.has(group.id)) continue
			group.requiresDecision ??= 'changes-another-ied'
			group.suggestedAction = 'skip'
		}
		listed.push(...impacts)
	}
	return listed
}

/**
 * The inputs outside an IED subscribed, through one of its control blocks, to data an entry of its data sets sends,
 * each with the entries sending it: read before an update writes, so that an input whose entries all go loses its
 * control block (`clearLostSubscriptions`). Reads: the IED's tree, the entries' data sets, holders and control blocks a
 * level at a time, and the inputs once.
 */
export async function readSubscriptionsTo(
	reader: IedReader,
	params: { instance: AnyTreeRecord },
): Promise<Subscription[]> {
	const nodes = flatten(params.instance)
	const inside = new Set(nodes.map((node) => node.id))
	const entries = nodes.filter((node) => node.tagName === 'FCDA')
	if (entries.length === 0) return []
	const read = await readDataSetEntries(reader, {
		removed: entries.map((entry) => ({ id: entry.id, groupId: entry.id })),
	})
	if (read.length === 0) return []
	const inputs = await reader.getRecordsByTagName(SUBSCRIBED_INPUT_TAG)
	return inputs.flatMap(function subscriptionOf(input): Subscription[] {
		if (inside.has(input.id)) return []
		const sending = read.filter((entry) => subscribes({ input, entry }))
		if (sending.length === 0) return []
		return [
			{
				input: { tagName: input.tagName, id: input.id },
				entryIds: sending.map((entry) => entry.groupId),
			},
		]
	})
}

/**
 * Clear the control block of each input subscribed before the update and no longer once it is written
 * (`CONTROL_BLOCK_ATTRIBUTES_BY_TAG`): its data source and internal address kept, it names no control block that no
 * longer sends its data. An input the update deleted, or one inside an IED with the `fix` engineering right (or received
 * with `dataflow`, the clearing none of the project's dataflow actions), is left as it is. The subscriptions read again from the IED as it stands, the inputs at once.
 */
export async function clearLostSubscriptions(
	tx: Core.Transaction<Config>,
	params: {
		subscriptions: readonly Subscription[]
		instanceRef: Scl.Ref<'IED'>
		/** The guard's reads of the lifecycle call (absent: one set for this clearing). */
		guard?: GuardReads
	},
): Promise<void> {
	if (params.subscriptions.length === 0) return
	const after = await tx.any.getTree(params.instanceRef)
	const still = after ? await readSubscriptionsTo(tx, { instance: after }) : []
	const stillIds = new Set(still.map((subscription) => subscription.input.id))
	const lost = params.subscriptions.filter((subscription) => !stillIds.has(subscription.input.id))
	if (lost.length === 0) return
	const inputs = (
		await tx.any.getRecords(
			lost.map((subscription) => subscription.input as Scl.Ref<Scl.ElementsOf>),
		)
	).flatMap((input) => (input ? [toRawRecord(input) as Scl.RawRecord<Scl.ElementsOf>] : []))
	// an input of an IED with the fix engineering right, or of one received with the dataflow right where clearing it
	// is none of the project's dataflow actions, is left as it is (`readOtherIedImpacts` lists it kept)
	const reasons = await readGuardedIedReasons(tx, {
		operations: inputs.map((input) => lostSubscriptionWriteOf({ input })),
		guard: params.guard,
	})
	for (const input of inputs) {
		if (reasons.has(input.id)) continue
		const names = CONTROL_BLOCK_ATTRIBUTES_BY_TAG.get(input.tagName) ?? []
		const cleared = Object.fromEntries(names.map((name) => [name, undefined]))
		// `update` removes an attribute given `undefined`; the untyped surface takes string values only
		await tx.any.update(toRef(input) as Scl.Ref<Scl.ElementsOf>, {
			attributes: cleared as unknown as Record<string, string>,
		})
	}
}

/**
 * The writes the candidates make, to judge them in a received dataflow IED: a deletion, an input's control block
 * cleared; a rename followed is judged when the rename writes (`followTupleTargetRename`).
 */
function candidateWritesOf(params: {
	candidates: readonly Candidate[]
	found: readonly (Core.AnyTrackedRecord | undefined)[]
}): Scl.Operation[] {
	const { candidates, found } = params
	const records = new Map(
		found.flatMap((record) =>
			record ? [[record.id, toRawRecord(record) as Scl.RawRecord<Scl.ElementsOf>] as const] : [],
		),
	)
	const writes = new Map<string, Scl.Operation>()
	for (const candidate of candidates) {
		const record = records.get(candidate.element.id)
		if (!record || writes.has(record.id) || candidate.effect === 'renamed') continue
		writes.set(
			record.id,
			candidate.effect === 'deleted'
				? cascadeWriteOf({ record })
				: lostSubscriptionWriteOf({ input: record }),
		)
	}
	return [...writes.values()]
}

/** The write losing its subscription makes to an input: its control block attributes cleared. */
function lostSubscriptionWriteOf(params: { input: Scl.RawRecord<Scl.ElementsOf> }): Scl.Operation {
	const { input } = params
	return cascadeWriteOf({
		record: input,
		cleared: CONTROL_BLOCK_ATTRIBUTES_BY_TAG.get(input.tagName) ?? [],
	})
}

/** The references of other IEDs a group's removal deletes or clears, and those waiting for a decision on it. */
function referenceCandidates(params: {
	groups: readonly DecisionGroup[]
	inside: ReadonlySet<string>
}): Candidate[] {
	const { groups, inside } = params
	const causesOf = new Map<string, string[]>()
	for (const group of groups) {
		for (const dependency of group.dependsOn) {
			causesOf.set(dependency, [...(causesOf.get(dependency) ?? []), group.id])
		}
	}
	const fromSideEffects = groups.flatMap((group) =>
		(group.sideEffects ?? []).flatMap((sideEffect): Candidate[] => {
			const { effect, element } = sideEffect
			// a counter left as it is is no impact on the other IED: the removal preview tells it
			if (effect === 'conf-rev-not-raised' || inside.has(element.id)) return []
			return [{ element, effect, groupId: group.id }]
		}),
	)
	const waiting = groups.flatMap((group): Candidate[] => {
		const { instanceRef } = group.primary
		if (group.requiresDecision !== 'names-deleted-data' || !instanceRef?.id) return []
		if (inside.has(instanceRef.id)) return []
		const effect = IMPACT_BY_CHANGE[group.change]
		if (!effect) return []
		const element = { tagName: instanceRef.tagName, id: instanceRef.id }
		// one listing per group deleting what it names: each waits for a decision
		return (causesOf.get(group.id) ?? [group.id]).map((groupId) => ({ element, effect, groupId }))
	})
	return [...fromSideEffects, ...waiting]
}

/**
 * The inputs outside the updated IED that lose their control block (`clearLostSubscriptions`): subscribed, through a
 * control block of the updated IED, to data every entry sending it leaves (removed, or the project's own whose removal
 * is offered). Listed under each group removing one of those entries: cleared once all of them are accepted. An input
 * the update deletes is not listed again.
 */
async function lostSubscriptionCandidates(
	query: Core.Query<Config>,
	params: {
		groups: readonly DecisionGroup[]
		instanceTree: AnyTreeRecord
		deleted: ReadonlySet<string>
	},
): Promise<Candidate[]> {
	const leaving = new Map(
		params.groups.flatMap((group) =>
			[group.primary, ...group.companions]
				.flatMap(nodeAndBelow)
				.filter((node) => node.tagName === 'FCDA' && LEAVING_CHANGES.has(node.change))
				.flatMap((node) =>
					node.instanceRef?.id ? [[node.instanceRef.id, group.id] as const] : [],
				),
		),
	)
	if (leaving.size === 0) return []
	const subscriptions = await readSubscriptionsTo(query, { instance: params.instanceTree })
	return subscriptions.flatMap(function lostOf({ input, entryIds }): Candidate[] {
		if (params.deleted.has(input.id)) return []
		if (!entryIds.every((id) => leaving.has(id))) return []
		const groupIds = [...new Set(entryIds.map((id) => leaving.get(id) ?? ''))]
		return groupIds.map((groupId) => ({ element: input, effect: 'cleared', groupId }))
	})
}

/** A diff node and every node below it. */
function nodeAndBelow(node: DiffNode): DiffNode[] {
	return [node, ...node.children.flatMap(nodeAndBelow)]
}

/**
 * The references outside the updated IED naming by uuid an element whose name the update changes (its path segment
 * differs once the group's attribute changes are written: a device's instance, a logical node's prefix, class or
 * instance, an access point's or a control block's name), or an element below it: their names follow the rename. One
 * read per referrer tag, only when a group renames anything.
 */
async function renamedCandidates(
	query: Core.Query<Config>,
	params: {
		groups: readonly DecisionGroup[]
		inside: ReadonlySet<string>
		instanceTree: AnyTreeRecord
	},
): Promise<Candidate[]> {
	const nodesById = new Map(flatten(params.instanceTree).map((node) => [node.id, node]))
	const renamedBy = new Map<string, string>()
	// a primary of the IED's specification the update moves: what names it, or what it holds, by a full path follows
	const movedOutside = await movedOutsideUuids(query, { groups: params.groups, nodesById })
	for (const [uuid, groupId] of movedOutside) renamedBy.set(uuid, groupId)
	for (const group of params.groups) {
		for (const node of [group.primary, ...group.companions]) {
			const record = node.instanceRef?.id ? nodesById.get(node.instanceRef.id) : undefined
			if (!record) continue
			// a moved element takes another path, as a renamed one does: what names it below follows
			const renamed =
				node.change === 'moved' || (node.change === 'modified' && renames({ record, node }))
			if (!renamed) continue
			for (const below of flatten(record)) {
				const uuid = readAttribute({ record: below, name: 'uuid', defaults: 'none' })
				if (uuid && !renamedBy.has(uuid)) renamedBy.set(uuid, group.id)
			}
		}
	}
	if (renamedBy.size === 0) return []
	// every referrer tag read before the walk, only when something is renamed
	const following = movedOutside.size
		? [...mergeReferrers(RENAME_FOLLOWING_REFERRERS, MOVE_FOLLOWING_REFERRERS)]
		: [...RENAME_FOLLOWING_REFERRERS]
	const readByTag = await Promise.all(
		following.map(function readReferrers([tagName]) {
			// dialecte-allow query-in-loop: one read per referrer tag (about ten): core reads one tag per call
			return query.getRecordsByTagName(tagName as Scl.ElementsOf)
		}),
	)
	const candidates: Candidate[] = []
	for (const [position, [, pairs]] of following.entries()) {
		for (const referrer of readByTag[position] ?? []) {
			if (params.inside.has(referrer.id)) continue
			const groupId = pairs
				.map((uuidAttribute) =>
					readAttribute({ record: referrer, name: uuidAttribute, defaults: 'none' }),
				)
				.map((uuid) => (uuid ? renamedBy.get(uuid) : undefined))
				.find((found) => found !== undefined)
			if (groupId) {
				candidates.push({
					element: { tagName: referrer.tagName, id: referrer.id },
					effect: 'renamed',
					groupId,
				})
			}
		}
	}
	return candidates
}

/**
 * The uuids of each element outside the IED a group moves (a primary of its specification) and of what it holds that a
 * reference can name, with the group moving it: the moved records read at once, what they hold in one walk.
 */
async function movedOutsideUuids(
	query: Core.Query<Config>,
	params: MovedOutsideParams,
): Promise<Map<string, string>> {
	const moved = params.groups.flatMap((group) =>
		group.primary.change === 'moved' &&
		group.primary.instanceRef?.id &&
		!params.nodesById.has(group.primary.instanceRef.id)
			? [{ ref: toRef(group.primary.instanceRef) as Scl.Ref<Scl.ElementsOf>, groupId: group.id }]
			: [],
	)
	const found = new Map<string, string>()
	if (moved.length === 0) return found
	const refs = moved.map(({ ref }) => ref)
	const records = await query.any.getRecords(refs)
	const below = (await query.findDescendantsOfEach(refs, {
		collect: [...MOVE_FOLLOWING_TARGETS] as never,
	})) as unknown as Readonly<Record<string, readonly AnyRawRecord[] | undefined>>[]
	for (const [position, { groupId }] of moved.entries()) {
		const held = Object.values(below[position] ?? {}).flatMap((records) => records ?? [])
		const record = records[position]
		for (const each of record ? [record, ...held] : held) {
			const uuid = readAttribute({ record: each, name: 'uuid', defaults: 'none' })
			if (uuid && !found.has(uuid)) found.set(uuid, groupId)
		}
	}
	return found
}

/** Maps of referrer tags to the uuid attributes they name by, as one: each tag once, each attribute once. */
function mergeReferrers(
	...maps: ReadonlyMap<string, readonly string[]>[]
): Map<string, readonly string[]> {
	const merged = new Map<string, readonly string[]>()
	for (const map of maps)
		for (const [tagName, attributes] of map)
			merged.set(tagName, [...new Set([...(merged.get(tagName) ?? []), ...attributes])])
	return merged
}

/** Whether the attribute changes a node lists give its element another path segment: it is renamed. */
export function renames(params: { record: AnyRawRecord; node: DiffNode }): boolean {
	const { record, node } = params
	if (!TUPLE_TARGET_KINDS.has(record.tagName) || !node.attributeChanges?.length) return false
	const changed = new Map(node.attributeChanges.map((change) => [change.name, change.after]))
	const attributes = record.attributes.flatMap((attribute) => {
		if (!changed.has(attribute.name)) return [attribute]
		const value = changed.get(attribute.name)
		return value === undefined ? [] : [{ ...attribute, value }]
	})
	const added = [...changed].flatMap(([name, value]) =>
		value !== undefined && !record.attributes.some((attribute) => attribute.name === name)
			? [{ name, value }]
			: [],
	)
	const after = { ...record, attributes: [...attributes, ...added] } as AnyRawRecord
	return getPathSegment(record)?.segment !== getPathSegment(after)?.segment
}

/**
 * Each removed entry with what it sends and the uuids of the control blocks sending its data set: the entries, their
 * data sets, the logical nodes holding them and their control blocks read a level at a time.
 */
async function readDataSetEntries(
	query: Core.Query<Config>,
	params: { removed: readonly { id: string; groupId: string }[] },
): Promise<DataSetEntry[]> {
	const records = await readLevel(query, {
		refs: params.removed.map(({ id }) => ({ tagName: 'FCDA', id })),
	})
	const dataSets = await readLevel(query, { refs: records.flatMap(parentOf) })
	const holders = await readLevel(query, { refs: dataSets.flatMap(parentOf) })
	const blocks = await readLevel(query, {
		refs: holders.flatMap((holder) =>
			holder.children.filter((child) => CONF_REV_CONTROL_TAGS.has(child.tagName)),
		),
	})
	const dataSetById = new Map(dataSets.map((dataSet) => [dataSet.id, dataSet]))
	const groupIdOf = new Map(params.removed.map(({ id, groupId }) => [id, groupId]))
	return records.flatMap((record): DataSetEntry[] => {
		const dataSet = record.parent ? dataSetById.get(record.parent.id) : undefined
		if (!dataSet?.parent) return []
		const holderId = dataSet.parent.id
		const name = readAttribute({ record: dataSet, name: 'name', defaults: 'none' })
		const blockUuids = new Set(
			blocks.flatMap((block) =>
				block.parent?.id === holderId &&
				readAttribute({ record: block, name: 'datSet', defaults: 'none' }) === name
					? [readAttribute({ record: block, name: 'uuid', defaults: 'none' })]
					: [],
			),
		)
		return [
			{
				lnUuid: readAttribute({ record, name: 'lnUuid', defaults: 'none' }),
				doName: readAttribute({ record, name: 'doName', defaults: 'none' }),
				daName: readAttribute({ record, name: 'daName', defaults: 'none' }),
				blockUuids,
				groupId: groupIdOf.get(record.id) ?? '',
			},
		]
	})
}

/** The records of one level, read at once: those the store no longer holds left out. */
async function readLevel(
	query: Core.Query<Config>,
	params: { refs: readonly { tagName: string; id: string }[] },
): Promise<Core.AnyTrackedRecord[]> {
	if (params.refs.length === 0) return []
	const found = await query.any.getRecords([...params.refs] as Scl.Ref<Scl.ElementsOf>[])
	return found.filter((record): record is Core.AnyTrackedRecord => record !== undefined)
}

/** A record's parent as a ref to read, none for the root. */
function parentOf(record: Core.AnyTrackedRecord): { tagName: string; id: string }[] {
	return record.parent ? [record.parent] : []
}

/**
 * Whether an input subscribes, through one of the entry's control blocks, to data the entry sends: the same logical
 * node (by uuid), and the data the entry sends, part of it, or data holding it.
 */
function subscribes(params: { input: Core.AnyTrackedRecord; entry: DataSetEntry }): boolean {
	const { input, entry } = params
	function read(name: string): string {
		return readAttribute({ record: input, name, defaults: 'none' })
	}
	if (!entry.lnUuid || read('lnUuid') !== entry.lnUuid) return false
	if (!entry.blockUuids.has(read('srcCBUuid'))) return false
	// the input names the data the entry sends, part of it, or data holding it (a whole data object)
	const doName = read('doName')
	const daName = read('daName')
	if (isWithin({ path: doName, below: entry.doName })) {
		return !entry.daName || !daName || overlaps({ path: daName, other: entry.daName })
	}
	return isWithin({ path: entry.doName, below: doName }) && !daName
}

/** Whether two dotted data paths name the same data, or one names data holding the other. */
function overlaps(params: { path: string; other: string }): boolean {
	const { path, other } = params
	return isWithin({ path, below: other }) || isWithin({ path: other, below: path })
}

/** Whether a dotted data path is the one given or below it. */
function isWithin(params: { path: string; below: string }): boolean {
	const { path, below } = params
	return path === below || path.startsWith(`${below}.`)
}

/**
 * The IED each record belongs to, by its name: the IED holding it, or, for a record under an LNode of the substation
 * (an input or an output of a function), the IED the LNode is bound to, else the one it is specified on. A record of the
 * updated IED's own specification is no other IED's: it is left out. Reads: the ancestries a level at a time, the
 * specified namings under those LNodes in one walk.
 */
async function owningIeds(
	reader: IedReader,
	params: OwningIedsParams,
): Promise<Map<string, OwningIed>> {
	const { records, updated, ieds } = params
	const ancestries = await readAncestries({ records, query: reader })
	const owners = new Map<string, OwningIed>()
	const underLNode = new Map<string, AnyRawRecord>()
	for (const record of records) {
		const ancestry = ancestries.get(record.id) ?? []
		const top = record.tagName === 'IED' ? record : ancestry[0]
		if (top?.tagName === 'IED') {
			owners.set(record.id, {
				name: readAttribute({ record: top, name: 'name', defaults: 'none' }),
				fixed: isFixed({ ancestry: [top] }),
				ref: { tagName: 'IED', id: top.id },
			})
			continue
		}
		const lnode = ancestry.findLast((ancestor) => ancestor.tagName === 'LNode')
		if (lnode) underLNode.set(record.id, lnode)
	}
	if (underLNode.size === 0) return owners
	const lnodes = [...new Map([...underLNode.values()].map((lnode) => [lnode.id, lnode])).values()]
	const namings = (await reader.findDescendantsOfEach(lnodes as Scl.Ref<'LNode'>[], {
		collect: ['LNodeSpecNaming'] as never,
	})) as unknown as Readonly<Record<string, readonly AnyRawRecord[] | undefined>>[]
	const specifiedOn = new Map(
		lnodes.map((lnode, position) => {
			const [naming] = namings[position]?.LNodeSpecNaming ?? []
			return [
				lnode.id,
				naming ? readAttribute({ record: naming, name: 'sIedName', defaults: 'none' }) : '',
			] as const
		}),
	)
	// the IEDs of the project by name, read once for the report and only when an LNode names one
	const projectIeds = await ieds()
	const iedRefByName = new Map(
		projectIeds.map(
			(ied) =>
				[
					readAttribute({ record: ied, name: 'name', defaults: 'none' }),
					{ tagName: 'IED', id: ied.id } as const,
				] as const,
		),
	)
	for (const [recordId, lnode] of underLNode) {
		const bound = readAttribute({ record: lnode, name: 'iedName', defaults: 'none' })
		const owner = bound && bound !== UNALLOCATED_IED_NAME ? bound : specifiedOn.get(lnode.id)
		// an LNode naming an IED sits outside it: never left as it is for that IED's right
		if (owner && owner !== UNALLOCATED_IED_NAME && owner !== updated)
			owners.set(recordId, { name: owner, fixed: false, ref: iedRefByName.get(owner) })
	}
	return owners
}

/** A tree's nodes, the root first. */
function flatten(node: AnyTreeRecord): AnyTreeRecord[] {
	return [node, ...node.tree.flatMap(flatten)]
}
