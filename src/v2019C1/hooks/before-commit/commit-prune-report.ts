import { COMMIT_PRUNE_REPORT, DATA_TYPE_TAGS } from './commit-prune-report.constants'
import { readRenameKept, readRenameNotFollowed, readStampKept } from './fixed-ieds'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { buildPathFromAncestry } from '@/v2019C1/extensions/reference/query/build/path-segment'
import { compareDocumentOrder } from '@/v2019C1/extensions/reference/query/find/compare-document-order'
import { readAttribute } from '@/v2019C1/helpers'
import { identityOf } from '@/v2019C1/hooks/shared/element-identity'

import type { PlannedCommit } from './commit-plan.types'
import type {
	CommitPrune,
	CommitPrunedContainer,
	CommitPrunedType,
} from './commit-prune-report.types'
import type { PrunedContainer } from './prune-emptied-containers.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, ReportToCaller } from '@dialecte/core'

// dialecte-allow shared-export-changed: the report gains the optional `paramRevsNotRaised`, emitted only when non-empty; its caller (commit-prune) returns it unchanged
/**
 * The commit-prune report of a planned commit, read through `query` before the commit stages what it planned (the
 * containers it prunes are still there): each container in document order with its identity, parent, owner, reason,
 * holds and what goes with it; the unused types with their records; the moves' removals; the LNodes released; the
 * refusals listed; the references normalised; the writes kept as they are in a fix IED. `stagedCount` is the number of
 * the transaction's own operations.
 */
export async function describeCommitPrune(params: {
	query: Core.Query<Config>
	operations: ReadonlyArray<Scl.Operation>
	planned: PlannedCommit
}): Promise<CommitPrune> {
	const { query, operations, planned } = params
	// the plan's guard reads, read again here: one set for the commit and its preview
	const renameKept = await readRenameKept(query, { operations, guard: planned.guard })
	const stampKept = await readStampKept(query, { operations, guard: planned.guard })
	const notFollowed = await readRenameNotFollowed(query, { operations })
	const containers = await describeContainers(query, { containers: planned.containers })
	return {
		stagedCount: operations.length,
		containers,
		types: describeTypes({ operations: planned.stagedBy.get('unusedTypes') ?? [] }),
		moves: planned.moveRemovals,
		released: planned.released,
		refusals: planned.refusals,
		normalised: planned.normalised,
		fixedKept: [...planned.fixedKept, ...renameKept, ...stampKept],
		notFollowed,
		...(planned.paramRevsNotRaised.length > 0
			? { paramRevsNotRaised: planned.paramRevsNotRaised }
			: {}),
	}
}

/** Hand the commit-prune report of `planned` to the caller of a prepare that asked for reports. */
export async function reportCommitPrune(params: {
	query: Core.Query<Config>
	operations: ReadonlyArray<Scl.Operation>
	planned: PlannedCommit
	reportToCaller: ReportToCaller
}): Promise<void> {
	const { reportToCaller, ...described } = params
	const report = await describeCommitPrune(described)
	reportToCaller({ key: COMMIT_PRUNE_REPORT, value: report })
}

/** Each container with its identity, parent, owner and holds, in document order: its records read once. */
async function describeContainers(
	query: Core.Query<Config>,
	params: { containers: readonly PrunedContainer[] },
): Promise<CommitPrunedContainer[]> {
	const { containers } = params
	if (containers.length === 0) return []
	const refs = containers.map((container) => toRef(container.element) as Scl.Ref<Scl.ElementsOf>)
	const read = await query.getRecords(refs)
	const records = read.flatMap((record) => (record ? [record] : []))
	if (records.length !== containers.length) {
		return throwDialecteError('ASSERTION_FAILED', {
			detail: 'describeCommitPrune: a container the commit prunes is not in the document',
		})
	}
	// the parent of a pruned container is read from its chain, a Private included
	const ancestries = await query.findAncestorsOfEach(records, { order: 'top-down', unwrap: [] })
	const described = containers.map(function describeContainer(container, index) {
		const record = records[index]
		const ancestry = ancestries[index] ?? []
		const path = buildPathFromAncestry({ record, ancestry })
		const owner = path?.segments.at(-1)?.ref
		const parentRecord = ancestry.at(-1)
		const parentName = parentRecord ? identityOf({ record: parentRecord }).name : undefined
		const entry: CommitPrunedContainer = {
			element: container.element,
			identity: identityOf({ record }),
			parent: { ...container.parent, ...(parentName ? { name: parentName } : {}) },
			...(path && owner?.id
				? { owner: { tagName: owner.tagName as Scl.ElementsOf, id: owner.id, path: path.path } }
				: {}),
			reason: container.reason,
			holds: inDocumentOrder({ root: record, byId: recordsById(container.within) }),
			goesWith: container.goesWith,
		}
		return { line: [...ancestry, record], entry }
	})
	return described
		.sort((first, second) => compareDocumentOrder({ first: first.line, second: second.line }))
		.map(({ entry }) => entry)
}

/** Records by id. */
function recordsById(
	records: readonly Scl.RawRecord<Scl.ElementsOf>[],
): ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>> {
	return new Map(records.map((record) => [record.id, record]))
}

/** The records of `byId` under `root`, depth first in their parents' child order. */
function inDocumentOrder(params: {
	root: AnyRawRecord
	byId: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): Scl.RawRecord<Scl.ElementsOf>[] {
	const { byId } = params
	const ordered: Scl.RawRecord<Scl.ElementsOf>[] = []
	const pending = [...params.root.children].reverse()
	while (pending.length > 0) {
		const next = pending.pop()
		const record = next ? byId.get(next.id) : undefined
		if (!record) continue
		ordered.push(record)
		pending.push(...[...record.children].reverse())
	}
	return ordered
}

/** The types the commit deletes as unused, each with the records it holds, from that step's deletes. */
function describeTypes(params: { operations: readonly Scl.Operation[] }): CommitPrunedType[] {
	const deleted = params.operations.flatMap((operation) =>
		operation.status === 'deleted' ? [operation.oldRecord] : [],
	)
	const byId = recordsById(deleted)
	return deleted
		.filter((record) => DATA_TYPE_TAGS.has(record.tagName))
		.map(function describeType(type): CommitPrunedType {
			const id = readAttribute({
				record: type,
				name: 'id',
				defaults: 'none',
				fullObject: true,
			})?.value
			return {
				element: { tagName: type.tagName, id: type.id },
				identity: id ? { id } : {},
				holds: inDocumentOrder({ root: type, byId }),
			}
		})
}
