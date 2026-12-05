import { createDataflowWriteJudge } from './dataflow-writes'
import { readGuardedIedRights } from './received-dataflow-ieds'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readIedSectionRecords } from '@/v2019C1/extensions/dataflow/query/ied-section'
import { readProjectId } from '@/v2019C1/extensions/dataflow/query/own-fix-ied'

import type { DataflowWriteJudge, IedContents, RawRecord } from './dataflow-writes.types'
import type { FixedIed, GuardedIedRights } from './fixed-ied-writes.types'
import type { GuardReads } from './guard-reads.types'
import type { Config } from '@/v2019C1/config'
import type { CollectedWithAncestry } from '@/v2019C1/extensions/reference/query/find/collect-with-ancestry.types'
import type * as Core from '@dialecte/core'

/** The reads of the guard over one reader, each made once and only when asked ({@link GuardReads}). */
export function createGuardReads(query: Core.Query<Config>): GuardReads {
	let projectId: Promise<string | undefined> | undefined
	let rights: Promise<GuardedIedRights> | undefined
	let ieds: Promise<readonly RawRecord[]> | undefined
	let iedSection: Promise<CollectedWithAncestry> | undefined
	let judge: DataflowWriteJudge | undefined
	const contentsByIed = new Map<string, Promise<IedContents>>()
	const reads: GuardReads = {
		query,
		projectId: function readHeaderId() {
			projectId ??= readProjectId(query)
			return projectId
		},
		rights: function readRights() {
			rights ??= readGuardedIedRights(reads)
			return rights
		},
		ieds: function readIeds() {
			ieds ??= readIedRecords(query)
			return ieds
		},
		iedSection: function readSection() {
			iedSection ??= readIedSectionRecords(query)
			return iedSection
		},
		contentsOf: function contentsOf(ied) {
			const known = contentsByIed.get(ied.id)
			if (known) return known
			const read = readIedContents(query, { ied })
			contentsByIed.set(ied.id, read)
			return read
		},
		judge: function dataflowJudge() {
			judge ??= createDataflowWriteJudge(reads)
			return judge
		},
	}
	return reads
}

async function readIedRecords(query: Core.Query<Config>): Promise<readonly RawRecord[]> {
	return (await query.getRecordsByTagName(IED_TAG)) as unknown as readonly RawRecord[]
}

/** The records under an IED, as the reader stands: one descendant read. */
async function readIedContents(
	query: Core.Query<Config>,
	params: { ied: FixedIed },
): Promise<IedContents> {
	const { ied } = params
	const descendants = (await query.findDescendants({
		tagName: IED_TAG,
		id: ied.id,
	})) as unknown as Readonly<Record<string, readonly RawRecord[] | undefined>>
	const byTag = new Map<string, readonly RawRecord[]>()
	const byId = new Map<string, RawRecord>()
	for (const [tagName, records] of Object.entries(descendants)) {
		const list = records ?? []
		byTag.set(tagName, list)
		for (const record of list) byId.set(record.id, record)
	}
	return { byTag, byId, ied: byId.get(ied.id) }
}
