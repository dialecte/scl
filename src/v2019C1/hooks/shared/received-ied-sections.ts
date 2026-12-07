import { findTargetsByUuid } from './find-targets-by-uuid'
import { recordOfOperation } from './operation-record'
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

import { toRawRecord } from '@dialecte/core/helpers'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { FixedIed, FixedIeds } from './fixed-ied-writes.types'
import type {
	ReceivedSection,
	SectionClimb,
	SectionClimbLevel,
	SectionClimbStep,
	SectionRootOf,
	SoughtBinding,
} from './received-ied-sections.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The records given that sit in what a received IED's project fixes outside the IED ({@link ReceivedSection}), by
 * record id: an LNode bound to one of the `received` IEDs, by its `iedName` or by its `lnUuid` naming one of their
 * logical nodes, or a ConnectedAP naming one of them, by its `iedName` or by its `apUuid` naming one of their access
 * points, with everything under it. A record moved by the operations is placed where it stood and where it stands. The
 * LNode or ConnectedAP is judged as it stands and as each operation on it left it, so a link to a received IED made,
 * changed or undone is one: bound before or after. Reads: nothing when no record carries a tag of those parts; else
 * one read per level for the parents the operations do not hold, climbing only while a parent's tag may sit under an
 * LNode or ConnectedAP; and, for those not bound by name, one uuid lookup per tag and one ancestor read per level up
 * to their IED.
 */
export async function readReceivedSections(
	query: Core.Query<Config>,
	params: {
		records: readonly Scl.RawRecord<Scl.ElementsOf>[]
		/** The batch the records come from: the records it holds, and each LNode's or ConnectedAP's writes. */
		operations: readonly Scl.Operation[]
		received: FixedIeds
	},
): Promise<Map<string, ReceivedSection>> {
	const { operations, received } = params
	const found = new Map<string, ReceivedSection>()
	if (received.size === 0) return found
	const records = params.records.filter(isInReceivedSectionTags)
	if (records.length === 0) return found
	const placed = [...records, ...movedFrom({ records, operations })]
	const rootOf = await readSectionRoots(query, { records: placed, operations })
	if (rootOf.size === 0) return found
	const roots = new Map([...rootOf.values()].map((root) => [root.id, root] as const))
	const ownerOf = await readSectionOwners(query, {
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
		const read = await readParents(query, { unread })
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

/** The parents no operation holds, read once for the level, by id. */
async function readParents(
	query: Core.Query<Config>,
	params: { unread: ReadonlyMap<string, Scl.Ref<Scl.ElementsOf>> },
): Promise<Map<string, Scl.RawRecord<Scl.ElementsOf>>> {
	const { unread } = params
	if (unread.size === 0) return new Map()
	const records = await query.getRecords<Scl.ElementsOf>([...unread.values()])
	return new Map(
		records.flatMap((record) =>
			record ? [[record.id, toRawRecord(record) as Scl.RawRecord<Scl.ElementsOf>] as const] : [],
		),
	)
}

/**
 * The received IED each LNode or ConnectedAP names, by its id: by name first, over the record as it stands then as
 * each operation on it left it; else by the uuid each names (`lnUuid`, `apUuid`), one lookup for all, the IED of each
 * element found read a level at a time.
 */
async function readSectionOwners(
	query: Core.Query<Config>,
	params: {
		roots: readonly Scl.RawRecord<Scl.ElementsOf>[]
		operations: readonly Scl.Operation[]
		received: FixedIeds
	},
): Promise<Map<string, FixedIed>> {
	const { roots, operations, received } = params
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
	const targets = await findTargetsByUuid(query, { sought })
	const elements = targets.filter((target) => target !== undefined)
	if (elements.length === 0) return owners
	const ancestries = await query.findAncestorsOfEach(elements, { stopAtTagName: IED_TAG })
	const iedOfTarget = new Map(
		elements.map(
			(element, index) =>
				[
					element.id,
					(ancestries[index] ?? []).find((ancestor) => ancestor.tagName === IED_TAG)?.id,
				] as const,
		),
	)
	sought.forEach(function ownBySought(entry, index) {
		if (owners.has(entry.root)) return
		const target = targets[index]
		const iedId = target ? iedOfTarget.get(target.id) : undefined
		const ied = iedId ? received.get(iedId) : undefined
		if (ied) owners.set(entry.root, ied)
	})
	return owners
}

/**
 * The received IED each LNode or ConnectedAP names by name, over its versions; for the others, the uuids they name to
 * look up, each with its LNode or ConnectedAP and the tags it may name.
 */
function ownersByName(params: {
	versionsOf: ReadonlyMap<string, readonly Scl.RawRecord<Scl.ElementsOf>[]>
	received: FixedIeds
}): { owners: Map<string, FixedIed>; sought: SoughtBinding[] } {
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
