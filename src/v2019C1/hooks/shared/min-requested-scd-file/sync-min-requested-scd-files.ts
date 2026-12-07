import {
	appendEntryOperations,
	createWrapperOperations,
	findProjectEntries,
	foldEntryOperations,
} from './entry-operations'

import { splitFixedIedWrites } from '@/v2019C1/hooks/shared/fixed-ied-writes'

import type { ScdFileReference } from './min-requested-scd-file.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { SplitFixedIedWrites } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'

/**
 * Make each IED's `MinRequestedSCDFiles` reference the current SCD: the entry whose `fileUuid` is
 * the `Header` uuid is created or brought up to the Header version and revision. Entries of other
 * projects are left untouched; duplicate entries of the current project are folded into one.
 *
 * Without a `Header` uuid there is no SCD to reference, so nothing is written. An IED with the `fix` engineering right
 * is never written: it is left out ({@link planMinRequestedScdFiles} returns it in `kept`; a hook has no list to give it
 * to).
 */
export async function syncMinRequestedScdFiles(
	query: Core.Query<Config>,
	params: {
		iedRefs: Scl.Ref<'IED'>[]
		/** The guard's reads of the hook run calling it (absent: one set for this call). */
		guard?: GuardReads
	},
): Promise<Scl.Operation[]> {
	const { operations } = await planMinRequestedScdFiles(query, params)
	return operations
}

/**
 * What {@link syncMinRequestedScdFiles} writes, and what it leaves out of an IED with the `fix` engineering right, in
 * `kept` (no caller lists it yet: the hooks drop it).
 */
export async function planMinRequestedScdFiles(
	query: Core.Query<Config>,
	params: {
		iedRefs: Scl.Ref<'IED'>[]
		/** The guard's reads of the hook run or commit calling it (absent: one set for this call). */
		guard?: GuardReads
	},
): Promise<SplitFixedIedWrites> {
	const { iedRefs, guard } = params
	if (iedRefs.length === 0) return { operations: [], kept: [] }

	const scdFile = await readCurrentScdFile(query)
	if (!scdFile) return { operations: [], kept: [] }

	const operations: Scl.Operation[] = []
	const syncedIedIds = new Set<string>()
	for (const iedRef of iedRefs) {
		if (syncedIedIds.has(iedRef.id)) continue
		syncedIedIds.add(iedRef.id)

		const iedOperations = await syncIed(query, { iedRef, scdFile })
		operations.push(...iedOperations)
	}
	return await splitFixedIedWrites(query, { operations, guard })
}

async function readCurrentScdFile(query: Core.Query<Config>): Promise<ScdFileReference | null> {
	const [header] = await query.getRecordsByTagName('Header')
	if (!header) return null

	const { uuid, version, revision } = await query.getAttributes(header)
	const fileUuid = uuid?.trim()
	if (!fileUuid) return null

	// A missing version or revision is reported by validation; the entry takes it as empty.
	return {
		fileType: 'SCD',
		fileUuid,
		version: version?.trim() ?? '',
		revision: revision?.trim() ?? '',
	}
}

async function syncIed(
	query: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'>; scdFile: ScdFileReference },
): Promise<Scl.Operation[]> {
	const { iedRef, scdFile } = params

	const ied = await query.getRecord(iedRef)
	if (!ied) return []

	const wrapper = await query.getChild(ied, 'MinRequestedSCDFiles')
	if (!wrapper) return createWrapperOperations({ ied, scdFile })

	const [kept, ...duplicates] = await findProjectEntries(query, {
		wrapper,
		fileUuid: scdFile.fileUuid,
	})
	if (!kept) return appendEntryOperations({ wrapper, scdFile })

	return foldEntryOperations(query, { wrapper, kept, duplicates, scdFile })
}
