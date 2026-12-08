import { CASCADE_PERF_SPAN, DATA_SET_ENTRY_TAG, DATA_SET_TAG } from './orphaned-refs.constants'
import { tupleOrphanOf, tupleReferrerTagsReached } from './tuple-orphans'

import { toRawRecord, widen } from '@dialecte/core/helpers'

import { KEEP_ON_ORPHAN_REFS, REFERENCE_TAGS, UUID_REFERENCE_PAIRS } from '@/v2019C1/constants'
import { readAttribute } from '@/v2019C1/helpers'
import { isEmptiedContainer } from '@/v2019C1/helpers/pruned-when-empty'
import { PRUNED_WHEN_EMPTY_TAGS } from '@/v2019C1/helpers/pruned-when-empty.constants'
import { confRevChangesOf, dataSetRemovalsOf } from '@/v2019C1/hooks/shared/data-set-entry'
import { DATA_SET_SENDER_TAGS } from '@/v2019C1/hooks/shared/data-set-entry.constants'
import { cascadeWriteOf, splitFixedIedWrites } from '@/v2019C1/hooks/shared/fixed-ied-writes'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { inTagReadOrder } from '@/v2019C1/hooks/shared/in-tag-read-order'
import { updatedOperation, withAttributeValues } from '@/v2019C1/hooks/shared/record-ops'

import type {
	CascadeState,
	DeleteCascade,
	DeletedSubtree,
	FixedIedRef,
	OrphanedRef,
	RefPairs,
	UuidReferrers,
} from './orphaned-refs.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

// ── Orphaned refs cleanup ─────────────────────────────────────────────────────

/**
 * Stage what deleting a subtree does to what refers to it ({@link collectDeleteCascade}): a reference keeping its
 * content has its uuid, path and companion attributes cleared; any other is deleted. Each parent losing children is
 * updated once. The record itself is deleted by the caller; a container left holding nothing goes at the commit.
 */
export async function cleanOrphanedRefs<GenericElement extends Scl.ElementsOf>(params: {
	record: Scl.RawRecord<GenericElement>
	query: Core.Query<Config>
	/** The guard's reads of the hook run (absent: one set for the cascade). */
	guard?: GuardReads
}): Promise<Scl.Operation[]> {
	const { record, query, guard } = params
	query.perf.start(CASCADE_PERF_SPAN)
	try {
		// a container a deleted reference empties is judged at the commit: the transaction may fill it again before
		const cascade = await collectDeleteCascade(query, {
			roots: [widen(record)],
			emptiesContainers: false,
			guard,
		})
		// a data set deleted itself is deleted by the store: what it leaves its control blocks still counts
		return await buildCascadeOperations(query, {
			cascade,
			deletedRoots: [],
			deletedElsewhere: record.tagName === DATA_SET_TAG ? [widen(record)] : [],
		})
	} finally {
		query.perf.stop(CASCADE_PERF_SPAN)
	}
}

/**
 * What deleting the roots does beyond their subtrees, read only: the references outside naming one of their elements
 * (`findOrphanedRefs`), deleted or cleared; with `emptiesContainers`, the containers a deleted reference leaves holding
 * nothing that have no reason to stay ({@link collectEmptiedAbove}); then what refers to what was deleted, in turn.
 * A deleted reference takes what it holds with it (`within`, read level by level, {@link readSubtreeRecords}); only
 * what a delete takes by itself is in `deleted`. A reference inside an IED with the `fix` engineering right, or inside
 * one received with the `dataflow` right where its write is none of the project's dataflow actions (a registration of
 * another project's IED), is never written: it is left as it is, listed in `fixedKept` with what the delete would have
 * done to it, and does not count as gone (the guarded IEDs read once, then the references of each round a level at a
 * time). The delete hook stages it, the
 * commit pass stages it for the containers it removes, a report lists it.
 */
export async function collectDeleteCascade(
	query: Core.Query<Config>,
	params: {
		roots: readonly Scl.RawRecord<Scl.ElementsOf>[]
		/** The containers a deleted reference leaves holding nothing go too, with what refers to them. */
		emptiesContainers: boolean
		/** Containers never judged empty (the commit's other operations give them a child). */
		kept?: ReadonlySet<string>
		/** Elements below a root that do not go with it (moved out before the delete), with what they hold. */
		stays?: ReadonlySet<string>
		/** The guard's reads over `query`, shared with the commit running the cascade (absent: one set for the cascade). */
		guard?: GuardReads
	},
): Promise<DeleteCascade> {
	const { emptiesContainers, kept } = params
	// one set of the guard's reads for every round
	const guard = params.guard ?? createGuardReads(query)
	const rootSubtree = await readSubtreeRecords(query, {
		records: params.roots,
		stays: params.stays,
	})
	const within = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	// a container pruned takes what it still holds (an `Authentication`, a `Private`): the store deletes by id only
	if (emptiesContainers) {
		const rootIds = new Set(params.roots.map((root) => root.id))
		for (const record of rootSubtree) if (!rootIds.has(record.id)) within.set(record.id, record)
	}
	let state: CascadeState = {
		gone: new Set(rootSubtree.map((record) => record.id)),
		causeById: new Map(),
		deleted: new Map(),
		within,
		cleared: new Map(),
		fixedKept: new Map(),
	}
	let subtree: readonly Scl.RawRecord<Scl.ElementsOf>[] = rootSubtree
	while (subtree.length > 0) {
		const round = await cascadeRound(query, { subtree, state, emptiesContainers, kept, guard })
		state = round.state
		subtree = round.next
	}
	const { gone, causeById, deleted, cleared, fixedKept } = state
	for (const id of state.within.keys()) deleted.delete(id)
	const stillThere = [...cleared.values()].filter((orphaned) => !gone.has(orphaned.record.id))
	return {
		gone,
		causeById,
		deleted: [...deleted.values()],
		within: [...state.within.values()],
		cleared: stillThere,
		fixedKept: [...fixedKept.values()].filter((listed) => !gone.has(listed.record.id)),
	}
}

/**
 * One round of the delete cascade over what went in the round before (`subtree`): the references naming it, those in a
 * guarded IED kept and listed once ({@link withFixedKept}), the others cleared or deleted ({@link writeOrphans}), a deleted
 * one taking what it holds ({@link takeWhatTheyHold}). Returns the cascade's state after the round (the one given is
 * left as it is) and what goes in it, for the next round.
 */
async function cascadeRound(
	query: Core.Query<Config>,
	params: {
		subtree: readonly Scl.RawRecord<Scl.ElementsOf>[]
		state: CascadeState
		emptiesContainers: boolean
		kept?: ReadonlySet<string>
		guard: GuardReads
	},
): Promise<{ state: CascadeState; next: Scl.RawRecord<Scl.ElementsOf>[] }> {
	const { subtree, emptiesContainers, kept, guard } = params
	// what goes in this round is named by references in turn: a relation a deleted equipment took has its own
	const found = await findOrphanedRefsInSubtrees({ subtree, query })
	const split = await splitFixedOrphans(query, {
		orphans: found,
		gone: params.state.gone,
		subtree,
		guard,
	})
	const listed = withFixedKept({ state: params.state, kept: split.kept })
	const written = await writeOrphans(query, {
		orphans: split.writable,
		state: listed,
		emptiesContainers,
		kept,
	})
	return await takeWhatTheyHold(query, written)
}

/** The state with the references kept in a fix IED listed once: deleted when one of the rounds would delete it. */
function withFixedKept(params: {
	state: CascadeState
	kept: readonly FixedIedRef[]
}): CascadeState {
	const fixedKept = new Map(params.state.fixedKept)
	for (const listed of params.kept) {
		if (fixedKept.get(listed.record.id)?.effect !== 'deleted')
			fixedKept.set(listed.record.id, listed)
	}
	return { ...params.state, fixedKept }
}

/**
 * The references of a round written: one keeping its content cleared, any other deleted with, when `emptiesContainers`,
 * the containers its delete leaves holding nothing. Returns the state after them and what the next step reads: the
 * references and containers deleted.
 */
async function writeOrphans(
	query: Core.Query<Config>,
	params: {
		orphans: readonly OrphanedRef[]
		state: CascadeState
		emptiesContainers: boolean
		kept?: ReadonlySet<string>
	},
): Promise<{
	state: CascadeState
	references: Scl.TrackedRecord<Scl.ElementsOf>[]
	containers: Scl.TrackedRecord<Scl.ElementsOf>[]
}> {
	const { state, emptiesContainers, kept } = params
	const gone = new Set(state.gone)
	const causeById = new Map(state.causeById)
	const deleted = new Map(state.deleted)
	const cleared = new Map(state.cleared)
	function recordCause(id: string, causeId: string | undefined): void {
		const cause = causeFor({ causeById, id, causeId })
		if (cause) causeById.set(id, cause)
	}
	const references: Scl.TrackedRecord<Scl.ElementsOf>[] = []
	const containers: Scl.TrackedRecord<Scl.ElementsOf>[] = []
	for (const orphaned of params.orphans) {
		const { id } = orphaned.record
		if (gone.has(id)) continue
		recordCause(id, orphaned.cause)
		if (orphaned.effect === 'cleared') {
			mergeCleared({ cleared, orphaned })
			continue
		}
		gone.add(id)
		deleted.set(id, orphaned.record)
		references.push(orphaned.record)
		if (!emptiesContainers) continue
		const emptied = await collectEmptiedAbove(query, { record: orphaned.record, gone, kept })
		for (const container of emptied) {
			deleted.set(container.id, container)
			recordCause(container.id, causeById.get(id) ?? id)
		}
		containers.push(...emptied)
	}
	return { state: { ...state, gone, causeById, deleted, cleared }, references, containers }
}

/**
 * What the deleted references and emptied containers of a round take with them: the records each holds go too
 * (`within`, not listed on their own), each with the cause of what holds it. Returns the state after them and what goes
 * in this round, for the next one.
 */
async function takeWhatTheyHold(
	query: Core.Query<Config>,
	params: {
		state: CascadeState
		references: readonly Scl.TrackedRecord<Scl.ElementsOf>[]
		containers: readonly Scl.TrackedRecord<Scl.ElementsOf>[]
	},
): Promise<{ state: CascadeState; next: Scl.RawRecord<Scl.ElementsOf>[] }> {
	const { state, references, containers } = params
	const gone = new Set(state.gone)
	const within = new Map(state.within)
	const causeById = new Map(state.causeById)
	function recordCause(id: string, causeId: string | undefined): void {
		const cause = causeFor({ causeById, id, causeId })
		if (cause) causeById.set(id, cause)
	}
	// each deleted reference takes what it holds, so those records go too and are not listed on their own
	const referenceSubtree = await readSubtreeRecords(query, { records: references })
	for (const record of recordsInsideAnother(referenceSubtree)) {
		gone.add(record.id)
		within.set(record.id, record)
	}
	// read roots first, level by level: a record's parent carries its cause before its turn comes
	for (const record of referenceSubtree) {
		if (record.parent) recordCause(record.id, causeById.get(record.parent.id))
	}
	// a container emptied takes what it still holds, nothing else naming it (an `Authentication`, a `Private`)
	const leftovers = (await readSubtreeRecords(query, { records: [...containers] })).filter(
		(record) => !gone.has(record.id) && !state.deleted.has(record.id),
	)
	for (const record of leftovers) {
		gone.add(record.id)
		within.set(record.id, record)
		if (record.parent) recordCause(record.id, causeById.get(record.parent.id))
	}
	return {
		state: { ...state, gone, within, causeById },
		next: [...referenceSubtree, ...containers, ...leftovers],
	}
}

/**
 * The record of the roots' subtrees a record goes with: its cause walked back through the earlier rounds; none when it
 * has one already or names no cause.
 */
function causeFor(params: {
	causeById: ReadonlyMap<string, string>
	id: string
	causeId: string | undefined
}): string | undefined {
	const { causeById, id, causeId } = params
	if (!causeId || causeById.has(id)) return undefined
	return causeById.get(causeId) ?? causeId
}

/**
 * The references a round finds, not gone yet, split: those sitting in an IED with the `fix` engineering right, or in
 * an IED received with the `dataflow` right where their write is none of the importing project's dataflow actions
 * (a registration of another project's IED, say), are kept with that IED (never written); the others are the round's
 * to write. Each reference's write is judged with what goes in the round ({@link splitFixedIedWrites}: the guarded
 * IEDs by one lookup, the references' IEDs a level at a time), and nothing is read when the round finds none.
 */
async function splitFixedOrphans(
	query: Core.Query<Config>,
	params: {
		orphans: readonly OrphanedRef[]
		gone: ReadonlySet<string>
		subtree: readonly Scl.RawRecord<Scl.ElementsOf>[]
		guard: GuardReads
	},
): Promise<{ writable: OrphanedRef[]; kept: FixedIedRef[] }> {
	const orphans = params.orphans.filter((orphaned) => !params.gone.has(orphaned.record.id))
	if (orphans.length === 0) return { writable: [], kept: [] }
	const writes = orphans.map((orphaned) =>
		cascadeWriteOf({
			record: toRawRecord(orphaned.record) as Scl.RawRecord<Scl.ElementsOf>,
			cleared: orphaned.effect === 'cleared' ? [...orphaned.attributes] : undefined,
		}),
	)
	const causes = params.subtree.map((record): Scl.Operation => ({
		status: 'deleted',
		oldRecord: record,
		newRecord: undefined,
	}))
	const { kept } = await splitFixedIedWrites(query, {
		operations: writes,
		causes,
		guard: params.guard,
	})
	const keptIn = new Map(kept.map((write) => [write.record.id, write.ied] as const))
	const split: { writable: OrphanedRef[]; kept: FixedIedRef[] } = { writable: [], kept: [] }
	for (const orphaned of orphans) {
		const ied = keptIn.get(orphaned.record.id)
		if (ied) split.kept.push({ ...orphaned, ied })
		else split.writable.push(orphaned)
	}
	return split
}

/**
 * The containers above a record that are left emptied once everything in `gone` is gone (`isEmptiedContainer`: holding
 * nothing else, or none of the children of a kind they require), walked up; each is added to `gone`. One already in
 * `gone` is not walked through.
 */
export async function collectEmptiedAbove(
	query: Core.Query<Config>,
	params: {
		record: Scl.RawRecord<Scl.ElementsOf>
		gone: Set<string>
		/** Containers the walk stops at, whatever they hold. */
		kept?: ReadonlySet<string>
	},
): Promise<Scl.TrackedRecord<Scl.ElementsOf>[]> {
	const { gone, kept } = params
	const emptied: Scl.TrackedRecord<Scl.ElementsOf>[] = []
	let parentRef = params.record.parent
	while (parentRef && PRUNED_WHEN_EMPTY_TAGS.has(parentRef.tagName) && !gone.has(parentRef.id)) {
		if (kept?.has(parentRef.id)) break
		const parent: Scl.TrackedRecord<Scl.ElementsOf> | undefined = await query.getRecord(parentRef)
		if (!parent || !isEmptiedContainer({ record: parent, gone })) break
		gone.add(parent.id)
		emptied.push(parent)
		parentRef = parent.parent
	}
	return emptied
}

/**
 * The operations of a cascade: each reference cleared, each record deleted (the roots given in `deletedRoots` too, and
 * what the deleted references hold), and one update per parent that stays and loses children.
 */
export async function buildCascadeOperations(
	query: Core.Query<Config>,
	params: {
		cascade: DeleteCascade
		deletedRoots: readonly Scl.TrackedRecord<Scl.ElementsOf>[]
		/** Records other operations of the same commit write, read instead of the staged state. */
		pending?: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
		/** Control blocks whose revision the transaction raised already: a data set change raises it once. */
		raised?: ReadonlySet<string>
		/** Data sets the store deletes itself (the delete hook's own record): their control blocks lose them, no delete staged. */
		deletedElsewhere?: readonly Scl.RawRecord<Scl.ElementsOf>[]
	},
): Promise<Scl.Operation[]> {
	const { cascade, deletedRoots, pending, raised, deletedElsewhere = [] } = params
	const operations: Scl.Operation[] = []
	for (const orphaned of cascade.cleared) {
		// a reference the same commit writes is cleared from what it writes
		const record = pending?.get(orphaned.record.id) ?? toRawRecord(orphaned.record)
		operations.push(buildClearedAttributesOp({ record, attributes: orphaned.attributes }))
	}
	const deleted = [...deletedRoots, ...cascade.deleted]
	for (const deletedRecord of [...deleted, ...cascade.within]) {
		operations.push({
			status: 'deleted',
			oldRecord: toRawRecord(deletedRecord),
			newRecord: undefined,
		})
	}
	const parentUpdates = await buildParentUpdates(query, { deleted, gone: cascade.gone, pending })
	// a control block losing a child and raising its revision is one update: the raise reads the parent update
	const staged = new Map(pending)
	for (const update of parentUpdates) {
		if (update.status === 'updated') staged.set(update.newRecord.id, update.newRecord)
	}
	const confRevRaises = await buildConfRevRaises(query, {
		deleted: [...deletedElsewhere, ...deleted],
		gone: cascade.gone,
		pending: staged,
		raised,
	})
	operations.push(...mergeUpdates({ first: parentUpdates, last: confRevRaises }))
	return operations
}

/**
 * Two lists of updates as one: an update of `last` to a record `first` also updates replaces it, keeping the record
 * as `first` read it.
 */
function mergeUpdates(params: {
	first: readonly Scl.Operation[]
	last: readonly Scl.Operation[]
}): Scl.Operation[] {
	const { first, last } = params
	const later = new Map(
		last.flatMap((operation): [string, Scl.Operation][] =>
			operation.status === 'updated' ? [[operation.newRecord.id, operation]] : [],
		),
	)
	const merged = first.map((operation): Scl.Operation => {
		const replacing = operation.status === 'updated' ? later.get(operation.newRecord.id) : undefined
		if (!replacing || replacing.status !== 'updated' || operation.status !== 'updated')
			return operation
		later.delete(operation.newRecord.id)
		return { status: 'updated', oldRecord: operation.oldRecord, newRecord: replacing.newRecord }
	})
	return [...merged, ...later.values()]
}

/**
 * One update per control block whose data set changes: one sending a data set that stays and loses entries (`FCDA`)
 * gets its configuration revision raised by 10000 ({@link confRevChangesOf}; one that 10000 would take past its limit, or that is no valid value, is left, as the removal side effects list); one sending a data set that goes (its last entry
 * gone, or deleted itself) loses its `datSet` too ({@link dataSetRemovalsOf}). The data sets, their logical nodes and
 * those nodes' control blocks are read a level at a time, only when an entry or a data set goes.
 */
async function buildConfRevRaises(
	query: Core.Query<Config>,
	params: {
		deleted: readonly Scl.RawRecord<Scl.ElementsOf>[]
		gone: ReadonlySet<string>
		pending?: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
		raised?: ReadonlySet<string>
	},
): Promise<Scl.Operation[]> {
	const { deleted, gone, pending, raised = new Set<string>() } = params
	const dataSetRefs = deleted.flatMap((record) =>
		record.tagName === DATA_SET_ENTRY_TAG && record.parent && !gone.has(record.parent.id)
			? [record.parent as Scl.Ref<Scl.ElementsOf>]
			: [],
	)
	const dataSets = await readStaying(query, { refs: dataSetRefs, pending })
	const removedDataSets = deleted.filter(
		(record) => record.tagName === DATA_SET_TAG && record.parent && !gone.has(record.parent.id),
	)
	const nodes = await readStaying(query, {
		refs: [...dataSets, ...removedDataSets].flatMap((dataSet) =>
			dataSet.parent && !gone.has(dataSet.parent.id)
				? [dataSet.parent as Scl.Ref<Scl.ElementsOf>]
				: [],
		),
		pending,
	})
	const blocks = await readStaying(query, {
		refs: nodes.flatMap(
			(node) =>
				node.children.filter(
					(child) => DATA_SET_SENDER_TAGS.has(child.tagName) && !gone.has(child.id),
				) as Scl.Ref<Scl.ElementsOf>[],
		),
		pending,
	})
	function blocksOf(dataSet: Scl.RawRecord<Scl.ElementsOf>): AnyRawRecord[] {
		return blocks.filter((block) => block.parent?.id === dataSet.parent?.id) as AnyRawRecord[]
	}
	const raises = dataSets.flatMap((dataSet) =>
		confRevChangesOf({
			dataSetName: readAttribute({ record: dataSet, name: 'name', defaults: 'none' }),
			blocks: blocksOf(dataSet),
		})
			.raises.filter(({ block }) => !raised.has(block.id))
			.map(({ block, confRev }) => controlBlockUpdate({ block, confRev, datSetRemoved: false })),
	)
	const removals = removedDataSets.flatMap((dataSet) =>
		dataSetRemovalsOf({
			dataSetName: readAttribute({ record: dataSet, name: 'name', defaults: 'none' }),
			blocks: blocksOf(dataSet),
		}).map(({ block, confRev }) =>
			controlBlockUpdate({
				block,
				confRev: raised.has(block.id) ? undefined : confRev,
				datSetRemoved: true,
			}),
		),
	)
	return [...raises, ...removals]
}

/** The update of a control block whose data set changed: its revision raised, its `datSet` removed with its data set. */
function controlBlockUpdate(params: {
	block: AnyRawRecord
	confRev: string | undefined
	datSetRemoved: boolean
}): Scl.Operation {
	const { block, confRev, datSetRemoved } = params
	const record = block as Scl.RawRecord<Scl.ElementsOf>
	return updatedOperation(
		record,
		withAttributeValues(record.attributes, [
			...(confRev === undefined ? [] : [{ name: 'confRev', value: confRev }]),
			...(datSetRemoved ? [{ name: 'datSet', value: undefined }] : []),
		]),
	)
}

/** The records of `refs`, each once, read in one batch; one the commit's other operations write taken from `pending`. */
async function readStaying(
	query: Core.Query<Config>,
	params: {
		refs: readonly Scl.Ref<Scl.ElementsOf>[]
		pending?: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
	},
): Promise<Scl.RawRecord<Scl.ElementsOf>[]> {
	const { pending } = params
	const unique = [
		...new Map(params.refs.flatMap((ref) => (ref.id ? [[ref.id, ref] as const] : []))).values(),
	]
	const toRead = unique.filter((ref) => !pending?.has(ref.id ?? ''))
	const read = toRead.length > 0 ? await query.getRecords<Scl.ElementsOf>(toRead) : []
	return [
		...unique.flatMap((ref) => {
			const written = pending?.get(ref.id ?? '')
			return written ? [written] : []
		}),
		...read.flatMap((record) => (record ? [toRawRecord(record)] : [])),
	]
}

/** The record ids of the subtrees of `records`, their wrappers included. */
export async function collectSubtreeIds(
	query: Core.Query<Config>,
	params: { records: readonly Scl.RawRecord<Scl.ElementsOf>[] },
): Promise<Set<string>> {
	const subtree = await readSubtreeRecords(query, { records: params.records })
	return new Set(subtree.map((record) => record.id))
}

/**
 * Every record of the subtrees of `records`, the roots first then level by level: it follows `children` whatever the
 * tag (a foreign element, a `Private`'s content), reading one level in one batched `query.getRecords`. A record with
 * no child costs no read; a child id that is no record is skipped; a record reached twice is returned once.
 */
export async function readSubtreeRecords(
	query: Core.Query<Config>,
	params: {
		records: readonly Scl.RawRecord<Scl.ElementsOf>[]
		/** Children not read, nor what they hold: elements that leave the subtree (moved out of it). */
		stays?: ReadonlySet<string>
	},
): Promise<Scl.RawRecord<Scl.ElementsOf>[]> {
	const seen = new Set<string>(params.stays)
	const subtree: Scl.RawRecord<Scl.ElementsOf>[] = []
	let level: Scl.RawRecord<Scl.ElementsOf>[] = []
	for (const record of params.records) {
		if (seen.has(record.id)) continue
		seen.add(record.id)
		level.push(record)
	}
	while (level.length > 0) {
		subtree.push(...level)
		const childRefs: Scl.Ref<Scl.ElementsOf>[] = []
		for (const record of level) {
			for (const childRef of record.children) {
				if (seen.has(childRef.id)) continue
				seen.add(childRef.id)
				childRefs.push(childRef as Scl.Ref<Scl.ElementsOf>)
			}
		}
		if (childRefs.length === 0) break
		const children = await query.getRecords<Scl.ElementsOf>(childRefs)
		level = children.filter((child) => child !== undefined)
	}
	return subtree
}

/**
 * The records of some read subtrees that sit inside another record of them: their parent is in the subtrees too, so
 * the roots left out, except one that lies inside another root.
 */
function recordsInsideAnother(
	subtree: readonly Scl.RawRecord<Scl.ElementsOf>[],
): Scl.RawRecord<Scl.ElementsOf>[] {
	const ids = new Set(subtree.map((record) => record.id))
	return subtree.filter((record) => record.parent !== null && ids.has(record.parent.id))
}

/** Record a reference cleared, the attributes of each removal naming it together. */
function mergeCleared(params: { cleared: Map<string, OrphanedRef>; orphaned: OrphanedRef }): void {
	const { cleared, orphaned } = params
	const known = cleared.get(orphaned.record.id)
	const attributes = new Set([...(known?.attributes ?? []), ...orphaned.attributes])
	cleared.set(orphaned.record.id, { ...orphaned, attributes })
}

/**
 * One update per parent that stays and loses children: its children list without them. The parents not in `pending`
 * are read in one `query.getRecords`.
 */
async function buildParentUpdates(
	query: Core.Query<Config>,
	params: {
		deleted: readonly Scl.TrackedRecord<Scl.ElementsOf>[]
		gone: ReadonlySet<string>
		pending?: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
	},
): Promise<Scl.Operation[]> {
	const { deleted, gone, pending } = params
	const parentIds = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const deletedRecord of deleted) {
		const { parent } = deletedRecord
		if (parent && !gone.has(parent.id)) parentIds.set(parent.id, parent as Scl.Ref<Scl.ElementsOf>)
	}
	const toRead = [...parentIds].flatMap(([parentId, parentRef]) =>
		pending?.has(parentId) ? [] : [parentRef],
	)
	const read = toRead.length > 0 ? await query.getRecords<Scl.ElementsOf>(toRead) : []
	const readById = new Map(read.flatMap((record) => (record ? [[record.id, record] as const] : [])))
	const operations: Scl.Operation[] = []
	for (const parentId of parentIds.keys()) {
		const parentRecord = pending?.get(parentId) ?? readById.get(parentId)
		if (!parentRecord) continue
		const children = parentRecord.children.filter((child) => !gone.has(child.id))
		operations.push({
			status: 'updated',
			oldRecord: toRawRecord(parentRecord),
			newRecord: toRawRecord({ ...parentRecord, children }),
		})
	}
	return operations
}

/**
 * The references outside some subtrees that name an element of them, each with what their deletion does to them:
 * `cleared` for a reference keeping its content (`KEEP_ON_ORPHAN_REFS`: its uuid, path and companion attributes go),
 * `deleted` for any other. A reference inside the subtrees goes with them. The references are looked up by the uuids of
 * the subtrees ({@link readUuidReferrers}); a reference tag is read whole only to order the records the transaction
 * wrote that several lookups of it answer.
 */
export async function findOrphanedRefs(params: {
	records: readonly Scl.RawRecord<Scl.ElementsOf>[]
	query: Core.Query<Config>
}): Promise<OrphanedRef[]> {
	const { records, query } = params
	const subtree = await readSubtreeRecords(query, { records })
	return findOrphanedRefsInSubtrees({ subtree, query })
}

/** {@link findOrphanedRefs} over subtrees already read. */
async function findOrphanedRefsInSubtrees(params: {
	subtree: readonly Scl.RawRecord<Scl.ElementsOf>[]
	query: Core.Query<Config>
}): Promise<OrphanedRef[]> {
	const { subtree, query } = params

	const subtreeIds = new Set<string>()
	const subtreeUuids = new Set<string>()
	const byUuid = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	const iedNames = new Set<string>()
	for (const record of subtree) {
		subtreeIds.add(record.id)
		const uuid = readAttribute({ record, name: 'uuid' })
		if (uuid) {
			subtreeUuids.add(uuid)
			byUuid.set(uuid, record)
		}
		if (record.tagName === 'IED')
			iedNames.add(readAttribute({ record, name: 'name', defaults: 'none' }))
	}
	if (subtreeUuids.size === 0) return []
	const deleted: DeletedSubtree = {
		ids: subtreeIds,
		byId: new Map(subtree.map((record) => [record.id, record])),
		byUuid,
		iedNames,
		uuidTags: new Set([...byUuid.values()].map((record) => record.tagName)),
	}

	const orphaned: OrphanedRef[] = []
	for (const { refTagName, refRecords } of await readUuidReferrers(query, { subtreeUuids })) {
		const refPairs = UUID_REFERENCE_PAIRS[refTagName]
		for (const refRecord of refRecords) {
			if (subtreeIds.has(refRecord.id)) continue
			const { attributes, cause } = collectOrphanedAttributes({ refPairs, refRecord, byUuid })
			if (attributes.size === 0) continue
			orphaned.push({
				record: refRecord,
				effect: orphanEffectOf({ tagName: refTagName }),
				attributes,
				...(cause ? { cause } : {}),
			})
		}
	}
	const tupleReferrers = await Promise.all(
		tupleReferrerTagsReached({ subtree: deleted }).map(function readReferrers(refTagName) {
			// dialecte-allow query-in-loop: one read per tuple referrer tag that can name what the delete removes (eleven at most): core reads one tag per call
			return query.getRecordsByTagName(refTagName)
		}),
	)
	for (const refRecord of tupleReferrers.flat()) {
		if (subtreeIds.has(refRecord.id)) continue
		const tupleOrphan = tupleOrphanOf({ refRecord, subtree: deleted })
		if (tupleOrphan) orphaned.push(tupleOrphan)
	}
	return orphaned
}

/**
 * The records of each reference tag (in `REFERENCE_TAGS` order) whose uuid attribute of a pair holds one of
 * `subtreeUuids`, each once, as the tag read would list them: one value-list `findByAttributes` per tag and uuid
 * attribute, all at once ({@link inTagReadOrder} for a tag several lookups answer).
 */
async function readUuidReferrers(
	query: Core.Query<Config>,
	params: { subtreeUuids: ReadonlySet<string> },
): Promise<UuidReferrers[]> {
	const uuids = [...params.subtreeUuids]
	const searches = REFERENCE_TAGS.flatMap((refTagName) =>
		UUID_REFERENCE_PAIRS[refTagName].map((pair) => ({
			refTagName,
			uuidAttribute: pair.attribute.uuid,
		})),
	)
	const found = await Promise.all(
		searches.map(function searchReferrers({ refTagName, uuidAttribute }) {
			// dialecte-allow query-in-loop: one lookup per reference tag and uuid attribute, for every uuid of the subtrees at once
			return query.findByAttributes({
				tagName: refTagName,
				// the attribute is named at run time: the filter type is per tag, the pair entries say it holds a uuid
				attributes: { [uuidAttribute]: uuids } as never,
			}) as Promise<Scl.TrackedRecord<Scl.ElementsOf>[]>
		}),
	)
	return Promise.all(
		REFERENCE_TAGS.map(async function referrersOfTag(refTagName) {
			const lookups = found.filter((_records, index) => searches[index].refTagName === refTagName)
			return {
				refTagName,
				refRecords: await inTagReadOrder(query, { tagName: refTagName, lookups }),
			}
		}),
	)
}

/**
 * What becomes of a reference whose target goes: one holding content of its own (`KEEP_ON_ORPHAN_REFS`: a signal, a
 * signal specification, a behaviour variable) is kept with its uuid, path and companions cleared; any other is deleted.
 */
export function orphanEffectOf(params: { tagName: string }): OrphanedRef['effect'] {
	return KEEP_ON_ORPHAN_REFS.has(params.tagName) ? 'cleared' : 'deleted'
}

// ── Attribute collection ──────────────────────────────────────────────────────

function collectOrphanedAttributes(params: {
	refPairs: RefPairs
	refRecord: Scl.TrackedRecord<Scl.ElementsOf>
	byUuid: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): { attributes: Set<string>; cause: string | undefined } {
	const { refPairs, refRecord, byUuid } = params
	const attributesToClear = new Set<string>()
	let cause: string | undefined

	for (const pair of refPairs) {
		const uuidValue = readAttribute({
			record: refRecord,
			name: pair.attribute.uuid,
			defaults: 'none',
		})
		const target = uuidValue ? byUuid.get(uuidValue) : undefined
		if (!target) continue

		cause ??= target.id
		attributesToClear.add(pair.attribute.uuid)
		attributesToClear.add(pair.attribute.path)
		for (const companion of pair.companions) {
			attributesToClear.add(companion.name)
		}
	}

	return { attributes: attributesToClear, cause }
}

// ── Operation builders ────────────────────────────────────────────────────────

function buildClearedAttributesOp(params: {
	record: Scl.RawRecord<Scl.ElementsOf>
	attributes: ReadonlySet<string>
}): Scl.Operation {
	const { record: refRecord, attributes: attributesToClear } = params
	const updatedAttributes = refRecord.attributes.filter(
		(attribute) => !attributesToClear.has(attribute.name),
	)
	return {
		status: 'updated',
		oldRecord: toRawRecord(refRecord),
		newRecord: toRawRecord({ ...refRecord, attributes: updatedAttributes }),
	}
}
