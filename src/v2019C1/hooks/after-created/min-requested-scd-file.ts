import { toRawRecord, widen } from '@dialecte/core/helpers'

import {
	findProjectEntries,
	foldEntryOperations,
	resolveAffectedIeds,
	syncMinRequestedScdFiles,
} from '@/v2019C1/hooks/shared'

import type { Scl, Config } from '@/v2019C1/config'
import type { ScdFileReference } from '@/v2019C1/hooks/shared'
import type * as Core from '@dialecte/core'

/**
 * Keep every IED's `MinRequestedSCDFiles` consistent as records are created:
 * - a created trigger (see the `MIN_REQUESTED_SCD_*_TRIGGER_TAGS` constants) syncs the affected
 *   IEDs to the current SCD;
 * - a second `MinRequestedSCDFiles` under one IED (a clone whose trigger content made the sync stage a wrapper
 *   before the cloned one) absorbs the content of the existing wrapper, which is removed, so one container remains;
 * - a `MinRequestedSCDFile` whose `fileUuid` is already listed absorbs the listed entries: the written entry survives,
 *   holding the values of the first one it absorbs (its managed values stay the project's listed ones) and the user
 *   attributes it sets, in its own position.
 */
export async function reconcileMinRequestedScdFileOnCreate<GenericElement extends Scl.ElementsOf>(
	query: Core.Query<Config>,
	params: { childRecord: Scl.RawRecord<GenericElement> },
): Promise<Scl.Operation[]> {
	const record = widen(params.childRecord)

	if (record.tagName === 'MinRequestedSCDFiles') {
		return absorbExistingWrappers(query, { wrapperId: record.id })
	}
	if (record.tagName === 'MinRequestedSCDFile') {
		return foldCreatedEntry(query, { entryId: record.id })
	}

	// @stopgap Edit-time stamping, see syncMinRequestedScdFileOnUpdate. The two merges above stay.
	const iedRefs = await iedsStampedOnCreate(query, { record })
	return syncMinRequestedScdFiles(query, { iedRefs })
}

/**
 * The IEDs a created record stamps with the current SCD ({@link reconcileMinRequestedScdFileOnCreate}): the IEDs of a
 * created trigger; none for a `MinRequestedSCDFiles` or `MinRequestedSCDFile` itself, merged instead.
 */
export async function iedsStampedOnCreate(
	query: Core.Query<Config>,
	params: { record: Scl.RawRecord<Scl.ElementsOf> },
): Promise<Scl.Ref<'IED'>[]> {
	const { record } = params
	if (record.tagName === 'MinRequestedSCDFiles' || record.tagName === 'MinRequestedSCDFile')
		return []
	return resolveAffectedIeds(query, { record })
}

async function absorbExistingWrappers(
	query: Core.Query<Config>,
	params: { wrapperId: string },
): Promise<Scl.Operation[]> {
	const { wrapperId } = params

	const wrapper = await query.getRecord({ tagName: 'MinRequestedSCDFiles', id: wrapperId })
	if (!wrapper?.parent) return []

	const ied = await query.getRecord({ tagName: 'IED', id: wrapper.parent.id })
	if (!ied) return []

	const wrappers = await query.getChildren(ied, 'MinRequestedSCDFiles')
	const existingWrappers = wrappers.filter((candidate) => candidate.id !== wrapperId)
	if (existingWrappers.length === 0) return []

	const operations: Scl.Operation[] = []
	const movedChildren: Scl.RawRecord<'MinRequestedSCDFiles'>['children'] = []
	for (const existingWrapper of existingWrappers) {
		const existingRecord = toRawRecord(existingWrapper)
		for (const childRef of existingRecord.children) {
			const child = await query.getRecord(childRef)
			if (!child) continue

			const childRecord = toRawRecord(widen(child))
			const movedChild = {
				...childRecord,
				parent: { id: wrapperId, tagName: 'MinRequestedSCDFiles' },
			}
			operations.push({
				status: 'updated',
				oldRecord: childRecord,
				newRecord: movedChild as Scl.RawRecord<Scl.ElementsOf>,
			})
			movedChildren.push(childRef)
		}
		operations.push({ status: 'deleted', oldRecord: widen(existingRecord), newRecord: undefined })
	}

	const wrapperRecord = toRawRecord(wrapper)
	const updatedWrapper: Scl.RawRecord<'MinRequestedSCDFiles'> = {
		...wrapperRecord,
		children: [...movedChildren, ...wrapperRecord.children],
	}
	const existingIds = new Set(existingWrappers.map((existingWrapper) => existingWrapper.id))
	const iedRecord = toRawRecord(ied)
	const updatedIed: Scl.RawRecord<'IED'> = {
		...iedRecord,
		children: iedRecord.children.filter((child) => !existingIds.has(child.id)),
	}

	return [
		...operations,
		{ status: 'updated', oldRecord: widen(wrapperRecord), newRecord: widen(updatedWrapper) },
		{ status: 'updated', oldRecord: widen(iedRecord), newRecord: widen(updatedIed) },
	]
}

async function foldCreatedEntry(
	query: Core.Query<Config>,
	params: { entryId: string },
): Promise<Scl.Operation[]> {
	const { entryId } = params

	const entry = await query.getRecord({ tagName: 'MinRequestedSCDFile', id: entryId })
	if (!entry?.parent) return []

	const fileUuid = await query.getAttribute(entry, { name: 'fileUuid' })
	if (!fileUuid) return []

	const wrapper = await query.getRecord({ tagName: 'MinRequestedSCDFiles', id: entry.parent.id })
	if (!wrapper) return []

	const projectEntries = await findProjectEntries(query, { wrapper, fileUuid })
	const [firstAbsorbed, ...otherAbsorbed] = projectEntries.filter(
		(projectEntry) => projectEntry.id !== entryId,
	)
	if (!firstAbsorbed) return []

	// the entry just written survives (the record whoever wrote it holds a ref to) and takes the values of the first entry
	// it absorbs, in document order: its managed values stay what the project already listed
	const scdFile = await readScdFileOf(query, { entry: firstAbsorbed, fileUuid })
	return foldEntryOperations(query, {
		wrapper,
		kept: entry,
		duplicates: [firstAbsorbed, ...otherAbsorbed],
		scdFile,
	})
}

async function readScdFileOf(
	query: Core.Query<Config>,
	params: { entry: Scl.TrackedRecord<'MinRequestedSCDFile'>; fileUuid: string },
): Promise<ScdFileReference> {
	const { entry, fileUuid } = params
	const { fileType, version, revision } = await query.getAttributes(entry)
	return { fileType, fileUuid, version, revision }
}
