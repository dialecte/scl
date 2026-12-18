import {
	appendEntryOperations,
	createWrapperOperations,
	findProjectEntries,
	foldEntryOperations,
} from './entry-operations'

import { toRawRecord } from '@dialecte/core/helpers'

import { readAttribute } from '@/v2019C1/helpers'
import { splitFixedIedWrites } from '@/v2019C1/hooks/shared/fixed-ied-writes'

import type { ScdFileReference } from './min-requested-scd-file.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { StepWrites } from '@/v2019C1/hooks/before-commit/commit-plan.types'
import type { SplitFixedIedWrites } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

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
		/** The current SCD, when the caller read it already (absent: read here). */
		scdFile?: ScdFileReference
		/** The writes of the commit's steps before, which the IEDs are read through (absent: as the store holds them). */
		writes?: StepWrites
	},
): Promise<SplitFixedIedWrites> {
	const { iedRefs, guard } = params
	if (iedRefs.length === 0) return { operations: [], kept: [] }

	const scdFile = params.scdFile ?? (await readCurrentScdFile(query))
	if (!scdFile) return { operations: [], kept: [] }

	const uniqueRefs = [...new Map(iedRefs.map((ref) => [ref.id, ref])).values()]
	const writes = params.writes ?? { pending: new Map(), gone: new Set<string>() }
	const read = await readThrough({ query, writes, refs: uniqueRefs })
	const ieds = read.flatMap((ied) => (ied ? [ied as Scl.TrackedRecord<'IED'>] : []))
	const wrapperRefs = ieds.flatMap((ied) => {
		const wrapper = toRawRecord(ied).children.find(
			(child) => child.tagName === 'MinRequestedSCDFiles',
		)
		return wrapper ? [{ tagName: 'MinRequestedSCDFiles' as const, id: wrapper.id }] : []
	})
	const wrapperRecords = (
		wrapperRefs.length > 0 ? await readThrough({ query, writes, refs: wrapperRefs }) : []
	) as (Scl.TrackedRecord<'MinRequestedSCDFiles'> | undefined)[]
	const wrapperByIed = new Map<string, Scl.TrackedRecord<'MinRequestedSCDFiles'>>()
	for (const wrapper of wrapperRecords) {
		const iedId = wrapper ? toRawRecord(wrapper).parent?.id : undefined
		if (wrapper && iedId) wrapperByIed.set(iedId, wrapper)
	}

	const operations: Scl.Operation[] = []
	for (const ied of ieds) {
		const iedOperations = await syncIed(query, { ied, wrapper: wrapperByIed.get(ied.id), scdFile })
		operations.push(...iedOperations)
	}
	return await splitFixedIedWrites(query, { operations, guard })
}

/**
 * The records of `refs` as the commit's steps before leave them: the record a step wrote, none for one a step deleted,
 * and the store's for every other (one read for those).
 */
async function readThrough(params: {
	query: Core.Query<Config>
	writes: StepWrites
	refs: readonly { tagName: Scl.ElementsOf; id: string }[]
}): Promise<(Core.AnyTrackedRecord | AnyRawRecord | undefined)[]> {
	const { query, writes, refs } = params
	const unwritten = refs.filter((ref) => !writes.pending.has(ref.id) && !writes.gone.has(ref.id))
	const stored =
		unwritten.length > 0 ? await query.getRecords(unwritten as Scl.Ref<Scl.ElementsOf>[]) : []
	const storedById = new Map(unwritten.map((ref, index) => [ref.id, stored[index]] as const))
	return refs.map((ref) => {
		if (writes.gone.has(ref.id)) return undefined
		return writes.pending.get(ref.id) ?? storedById.get(ref.id)
	})
}

/** The SCD the Header names (uuid, version, revision), or `null` without a Header uuid. */
export async function readCurrentScdFile(
	query: Core.Query<Config>,
): Promise<ScdFileReference | null> {
	const [header] = await query.getRecordsByTagName('Header')
	return header ? scdFileOfHeader({ header }) : null
}

/** The SCD a Header record names, read from the record itself (no read), or `null` without a uuid. */
export function scdFileOfHeader({ header }: { header: AnyRawRecord }): ScdFileReference | null {
	const fileUuid = readAttribute({ record: header, name: 'uuid', defaults: 'none' })?.trim()
	if (!fileUuid) return null

	// A missing version or revision is reported by validation; the entry takes it as empty.
	return {
		fileType: 'SCD',
		fileUuid,
		version: readAttribute({ record: header, name: 'version', defaults: 'none' })?.trim() ?? '',
		revision: readAttribute({ record: header, name: 'revision', defaults: 'none' })?.trim() ?? '',
	}
}

async function syncIed(
	query: Core.Query<Config>,
	params: {
		ied: Scl.TrackedRecord<'IED'>
		wrapper: Scl.TrackedRecord<'MinRequestedSCDFiles'> | undefined
		scdFile: ScdFileReference
	},
): Promise<Scl.Operation[]> {
	const { ied, wrapper, scdFile } = params

	if (!wrapper) return createWrapperOperations({ ied, scdFile })

	const [kept, ...duplicates] = await findProjectEntries(query, {
		wrapper,
		fileUuid: scdFile.fileUuid,
	})
	if (!kept) return appendEntryOperations({ wrapper, scdFile })

	return foldEntryOperations(query, { wrapper, kept, duplicates, scdFile })
}
