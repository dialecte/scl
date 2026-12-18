import { createDataflowWriteJudge } from './dataflow-writes'
import { scdFileOfHeader } from './min-requested-scd-file/sync-min-requested-scd-files'
import { readGuardedIedRights } from './received-dataflow-ieds'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readIedSectionRecords } from '@/v2019C1/extensions/dataflow/query/ied-section'
import { readAttribute } from '@/v2019C1/helpers'

import type { DataflowWriteJudge, IedContents, RawRecord } from './dataflow-writes.types'
import type { FixedIed, IedRightsRead } from './fixed-ied-writes.types'
import type { GuardMemo, GuardReads } from './guard-reads.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The reads of the guard over one reader, each made once per state of the reader and only when asked
 * ({@link GuardReads}): over a transaction, a read made before a write is made again after it, so one set serves a
 * whole call writing as it goes.
 */
export function createGuardReads(
	query: Core.Query<Config>,
	params: {
		/** The transaction's operations, when the reader is not the transaction itself (a commit's reader). */
		transaction?: readonly Scl.Operation[]
	} = {},
): GuardReads {
	let memo = emptyMemo()
	let readAt = stagedOperationsOf(query).length
	let judge: DataflowWriteJudge | undefined
	const reads: GuardReads = {
		query,
		transaction: function transactionOperations() {
			return params.transaction ?? stagedOperationsOf(query)
		},
		projectId: async function readHeaderId() {
			const header = await readHeader()
			return header && readAttribute({ record: header, name: 'id', defaults: 'none' })
		},
		scdFile: async function readScdFile() {
			const header = await readHeader()
			return header ? scdFileOfHeader({ header }) : null
		},
		rights: readRights,
		received: async function readReceived() {
			const { received } = await readRights()
			return received
		},
		ieds: function readIeds() {
			const reading = currentMemo()
			reading.ieds ??= readIedRecords(query)
			return reading.ieds
		},
		iedSection: function readSection() {
			const reading = currentMemo()
			reading.iedSection ??= readIedSectionRecords(query)
			return reading.iedSection
		},
		contentsOf: function contentsOf(ied) {
			const { contentsByIed } = currentMemo()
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

	// the Header, one read for the project id and the SCD it names
	function readHeader(): Promise<AnyRawRecord | undefined> {
		const reading = currentMemo()
		reading.header ??= query.getRecordsByTagName('Header').then(([header]) => header)
		return reading.header
	}

	// the guarded and the received IEDs, one read for both
	function readRights(): Promise<IedRightsRead> {
		const reading = currentMemo()
		reading.rights ??= readGuardedIedRights(reads)
		return reading.rights
	}

	// the reads of the reader as it stands: the transaction's log grown since, they start again
	function currentMemo(): GuardMemo {
		const size = stagedOperationsOf(query).length
		if (size !== readAt) {
			memo = emptyMemo()
			readAt = size
		}
		return memo
	}
}

function emptyMemo(): GuardMemo {
	return { contentsByIed: new Map() }
}

/** The operations a transaction staged so far, in order; none for a reader that is no transaction. */
function stagedOperationsOf(query: Core.Query<Config>): readonly Scl.Operation[] {
	return isTransaction(query) ? (query.getStagedOperations() as readonly Scl.Operation[]) : []
}

function isTransaction(query: Core.Query<Config>): query is Core.Transaction<Config> {
	return 'getStagedOperations' in query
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
