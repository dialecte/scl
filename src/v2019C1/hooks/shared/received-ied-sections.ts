import { findTargetsByUuid } from './find-targets-by-uuid'
import { recordOfOperation } from './operation-record'
import { isOwnProjectIed } from './own-project'
import { readUnheldParents } from './read-unheld-parents'
import {
	ACCESS_POINT_TARGET_TAGS,
	ADDRESS_SECTION_TAGS,
	CONNECTED_AP_IED_NAME_ATTRIBUTE,
	CONNECTED_AP_TAG,
	CONNECTED_AP_UUID_ATTRIBUTE,
	LN_LINK_IED_NAME_ATTRIBUTE,
	LN_LINK_SECTION_TAGS,
	LN_LINK_TAG,
	LN_LINK_TARGET_TAGS,
	LN_LINK_UUID_ATTRIBUTE,
} from './received-ied-sections.constants'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { FixedIed, FixedIeds } from './fixed-ied-writes.types'
import type { GuardReads } from './guard-reads.types'
import type {
	ReceivedSection,
	SectionClimb,
	SectionClimbLevel,
	SectionClimbStep,
	SectionOwnersByName,
	SectionRootOf,
	SoughtBinding,
} from './received-ied-sections.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The records given that sit in what a received IED's project fixes outside the IED ({@link ReceivedSection}), by
 * record id: an LNode bound to one of the `received` IEDs, by its `iedName` or by its `lnUuid` naming one of their
 * logical nodes, or a ConnectedAP naming one of them, by its `iedName` or by its `apUuid` naming one of their access
 * points, with everything under it. A record moved by the operations is placed where it stood and where it stands. The
 * LNode or ConnectedAP is judged as it stands and as each operation on it left it, so a link to a received IED made,
 * changed or undone is one: bound before or after. Reads: nothing when no record carries a tag of those parts; else
 * one read per level for the parents the operations do not hold, climbing only while a parent's tag may sit under an
 * LNode or ConnectedAP; and, for those not bound by name, one uuid lookup per tag over all their uuids, placed in their
 * IED by the guard's IED section.
 */
export async function readReceivedSections(params: {
	/** The guard's reads over the reader: its query, and the received IEDs' records. */
	guard: GuardReads
	records: readonly Scl.RawRecord<Scl.ElementsOf>[]
	/** The batch the records come from: the records it holds, and each LNode's or ConnectedAP's writes. */
	operations: readonly Scl.Operation[]
	received: FixedIeds
}): Promise<Map<string, ReceivedSection>> {
	const { guard, operations, received } = params
	const found = new Map<string, ReceivedSection>()
	if (received.size === 0) return found
	const records = params.records.filter(isInReceivedSectionTags)
	if (records.length === 0) return found
	const placed = [...records, ...movedFrom({ records, operations })]
	const rootOf = await readSectionRoots(guard.query, { records: placed, operations })
	if (rootOf.size === 0) return found
	const roots = new Map([...rootOf.values()].map((root) => [root.id, root] as const))
	const ownerOf = await readSectionOwners({
		guard,
		roots: [...roots.values()],
		operations,
		received,
	})
	for (const record of placed) {
		if (found.has(record.id)) continue
		const root = rootOf.get(placementKey({ record }))
		const ied = root ? ownerOf.get(root.id) : undefined
		if (!root || !ied) continue
		found.set(record.id, { ied, kind: root.tagName === LN_LINK_TAG ? 'ln-link' : 'address', root })
	}
	return found
}

/**
 * The IEDs of `fix` received from another project as the transaction found them: an IED the transaction updates is
 * judged on its record before its first update (one handed to another project in the transaction is still this
 * project's for it, one taken back is still received); the others as the reader stands. Reads: the guard's received
 * IEDs, and the Header id once when the transaction updates one of them.
 */
export async function readReceivedBefore(params: {
	guard: GuardReads
	fix: FixedIeds
}): Promise<FixedIeds> {
	const { guard, fix } = params
	if (fix.size === 0) return new Map()
	const receivedNow = await guard.received()
	const firstOfIed = new Map<string, Scl.Operation>()
	for (const operation of guard.transaction()) {
		const record = recordOfOperation({ operation })
		if (fix.has(record.id) && !firstOfIed.has(record.id)) firstOfIed.set(record.id, operation)
	}
	const updated = [...firstOfIed.values()].some((operation) => operation.status === 'updated')
	const projectId = updated ? await guard.projectId() : undefined
	return new Map(
		[...fix].filter(function receivedBefore([id]) {
			const first = firstOfIed.get(id)
			if (first?.status !== 'updated') return receivedNow.has(id)
			return !isOwnProjectIed({ ied: first.oldRecord as AnyRawRecord, projectId })
		}),
	)
}

/** The ids of the IEDs `causes` delete whole: their LN links and addresses go with them. */
export function iedsDeletedBy(params: { causes: readonly Scl.Operation[] }): Set<string> {
	return new Set(
		params.causes.flatMap((operation) =>
			operation.status === 'deleted' && operation.oldRecord.tagName === IED_TAG
				? [operation.oldRecord.id]
				: [],
		),
	)
}

/** Whether a record carries a tag an LNode or a ConnectedAP, or what either holds, may carry. */
export function isInReceivedSectionTags(record: { tagName: string }): boolean {
	return LN_LINK_SECTION_TAGS.has(record.tagName) || ADDRESS_SECTION_TAGS.has(record.tagName)
}

function isSectionRoot(record: { tagName: string }): boolean {
	return record.tagName === LN_LINK_TAG || record.tagName === CONNECTED_AP_TAG
}

/** Where the records given stood before an operation moved them: their old records, keyed apart. */
function movedFrom(params: {
	records: readonly Scl.RawRecord<Scl.ElementsOf>[]
	operations: readonly Scl.Operation[]
}): Scl.RawRecord<Scl.ElementsOf>[] {
	const ids = new Set(params.records.map((record) => record.id))
	return params.operations.flatMap(function oldPlace(operation) {
		if (operation.status !== 'updated' || !ids.has(operation.oldRecord.id)) return []
		if (operation.oldRecord.parent?.id === operation.newRecord.parent?.id) return []
		return [operation.oldRecord]
	})
}

/** A record's key among the placements: its id, and its parent's for a former place. */
function placementKey(params: { record: Scl.RawRecord<Scl.ElementsOf> }): string {
	const { record } = params
	return `${record.id}|${record.parent?.id ?? ''}`
}

/**
 * The LNode or ConnectedAP holding each record (the record itself included), by placement: each record climbs its
 * parents, through the records the operations hold (a subtree created or deleted together) or else one read per level
 * for all, and stops at the first parent whose tag an LNode or ConnectedAP cannot hold (a `Val` under a `DAI` stops at
 * once, reading nothing).
 */
async function readSectionRoots(
	query: Core.Query<Config>,
	params: {
		records: readonly Scl.RawRecord<Scl.ElementsOf>[]
		operations: readonly Scl.Operation[]
	},
): Promise<SectionRootOf> {
	const held = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	for (const operation of params.operations) {
		const record = recordOfOperation({ operation })
		held.set(record.id, record)
	}
	const rootOf = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	let climbing: SectionClimb[] = params.records.map((record) => ({
		key: placementKey({ record }),
		at: record,
	}))
	while (climbing.length > 0) {
		const { found, next, unread } = climbOneLevel({ climbing, held })
		for (const [key, root] of found) rootOf.set(key, root)
		const read = await readUnheldParents(query, { unread })
		climbing = next.flatMap(function placeRead(entry) {
			const at = entry.at ?? read.get(entry.parentId)
			return at ? [{ key: entry.key, at }] : []
		})
	}
	return rootOf
}

/**
 * One level of the climb: a record that is an LNode or ConnectedAP is its placement's root, found; one whose parent may sit
 * under neither leaves the climb; the others go on with their parent, held or to read.
 */
function climbOneLevel(params: {
	climbing: readonly SectionClimb[]
	held: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): SectionClimbLevel {
	const { climbing, held } = params
	const found = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	const next: SectionClimbStep[] = []
	const unread = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const { key, at } of climbing) {
		if (isSectionRoot(at)) {
			found.set(key, at)
			continue
		}
		const parent = at.parent
		if (!parent || !isInReceivedSectionTags(parent)) continue
		const heldParent = held.get(parent.id)
		if (!heldParent) unread.set(parent.id, parent as Scl.Ref<Scl.ElementsOf>)
		next.push({ key, at: heldParent, parentId: parent.id })
	}
	return { found, next, unread }
}

/**
 * The received IED each LNode or ConnectedAP names, by its id: by name first, over the record as it stands then as
 * each operation on it left it; else by the uuid each names (`lnUuid`, `apUuid`), among the logical nodes and access
 * points of the received IEDs, which the guard reads once each.
 */
async function readSectionOwners(params: {
	guard: GuardReads
	roots: readonly Scl.RawRecord<Scl.ElementsOf>[]
	operations: readonly Scl.Operation[]
	received: FixedIeds
}): Promise<Map<string, FixedIed>> {
	const { guard, roots, operations, received } = params
	const versionsOf = new Map<string, Scl.RawRecord<Scl.ElementsOf>[]>(
		roots.map((root) => [root.id, [root]]),
	)
	for (const operation of operations) {
		const versions = versionsOf.get(recordOfOperation({ operation }).id)
		if (!versions) continue
		if (operation.status !== 'created') versions.push(operation.oldRecord)
		if (operation.status !== 'deleted') versions.push(operation.newRecord)
	}
	const { owners, sought } = ownersByName({ versionsOf, received })
	if (sought.length === 0) return owners
	const targets = await readReceivedUuidTargets({ guard, sought, received })
	sought.forEach(function bindByUuid(entry, index) {
		const ied = targets[index]
		if (ied && !owners.has(entry.root)) owners.set(entry.root, ied)
	})
	return owners
}

/**
 * The received IED holding the element each sought uuid names, `undefined` when it names none or one outside them: one
 * uuid lookup per tag over every uuid sought ({@link findTargetsByUuid}), pending writes seen, and each element placed
 * in its IED by the guard's IED section, with no ancestor read.
 */
// dialecte-allow duplicate-read: one lookup per tag over the sought uuids only; readLiveTargetUuids reads every target tag whole
async function readReceivedUuidTargets(params: {
	guard: GuardReads
	sought: readonly SoughtBinding[]
	received: FixedIeds
}): Promise<(FixedIed | undefined)[]> {
	const { guard, sought, received } = params
	const found = await findTargetsByUuid(guard.query, { sought })
	if (found.every((target) => target === undefined)) return found.map(() => undefined)
	const section = await guard.iedSection()
	return found.map(function receivedIedOf(target) {
		if (!target) return undefined
		const ied = section.ancestryOf(target.id).find((record) => record.tagName === IED_TAG)
		return ied ? received.get(ied.id) : undefined
	})
}

/**
 * The received IED each LNode or ConnectedAP names by name, over its versions; for the others, the uuids they name to
 * look up, each with its LNode or ConnectedAP and the tags it may name.
 */
function ownersByName(params: {
	versionsOf: ReadonlyMap<string, readonly Scl.RawRecord<Scl.ElementsOf>[]>
	received: FixedIeds
}): SectionOwnersByName {
	const { versionsOf, received } = params
	const byName = new Map<string, FixedIed>()
	for (const ied of received.values()) if (ied.name) byName.set(ied.name, ied)
	const owners = new Map<string, FixedIed>()
	const sought: SoughtBinding[] = []
	for (const [id, versions] of versionsOf) {
		const named = versions
			.map((version) =>
				byName.get(
					readAttribute({
						record: version,
						name: bindingNameAttributeOf(version),
						defaults: 'none',
					}),
				),
			)
			.find((ied) => ied !== undefined)
		if (named) {
			owners.set(id, named)
			continue
		}
		for (const version of versions) {
			const uuid = readAttribute({
				record: version,
				name: bindingUuidAttributeOf(version),
				defaults: 'none',
			})
			if (uuid) sought.push({ root: id, uuid, targetTagNames: boundTagsOf(version) })
		}
	}
	return { owners, sought }
}

// dialecte-allow duplicate-read: picks the attribute by the section root's tag, LNode or ConnectedAP
function bindingNameAttributeOf(root: { tagName: string }): string {
	return root.tagName === LN_LINK_TAG ? LN_LINK_IED_NAME_ATTRIBUTE : CONNECTED_AP_IED_NAME_ATTRIBUTE
}

// dialecte-allow duplicate-read: picks the attribute by the section root's tag, LNode or ConnectedAP
function bindingUuidAttributeOf(root: { tagName: string }): string {
	return root.tagName === LN_LINK_TAG ? LN_LINK_UUID_ATTRIBUTE : CONNECTED_AP_UUID_ATTRIBUTE
}

function boundTagsOf(root: { tagName: string }): readonly string[] {
	return root.tagName === LN_LINK_TAG ? LN_LINK_TARGET_TAGS : ACCESS_POINT_TARGET_TAGS
}
