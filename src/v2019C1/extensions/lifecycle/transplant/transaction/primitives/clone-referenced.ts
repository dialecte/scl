import { cloneTree } from './clone-tree'

import { UUID_REFERENCE_PAIRS } from '@/v2019C1/constants'
import { DESCENDANTS } from '@/v2019C1/definition'
import { readAttribute } from '@/v2019C1/helpers'
import { sortInDocumentOrder } from '@/v2019C1/helpers/document-order'

import type { CloneRefsFn, ResolveTargetParent } from './clone-referenced.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { RefTagName, TargetOf } from '@/v2019C1/extensions/reference'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord, OmitEntry } from '@dialecte/core'

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Collects unique target refs from `refTagName` descendants inside `scopeRef`
 * that do not yet exist in the target transaction.
 *
 * Returns source-side refs ready to be cloned, in document order.
 */
// dialecte-allow shared-export-changed: only the name of a local variable changed, the behaviour is the same
export async function findMissingReferencedRecords<
	Ref extends RefTagName,
	Target extends TargetOf<Ref>,
>(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		scopeRef: Scl.Ref<Scl.AncestorsOf<Ref>>
		refTagName: Ref
		targetTagName: Target
		/**
		 * Source record ids already cloned earlier in this extraction (e.g. as part of
		 * a function subtree). Their clones carry remapped uuids, so the source-uuid
		 * existence check below cannot see them — skip by source id to avoid cloning
		 * a misplaced duplicate.
		 */
		alreadyCloned?: ReadonlySet<string>
	},
): Promise<Scl.Ref<Target>[]> {
	const { sourceQuery, scopeRef, refTagName, targetTagName, alreadyCloned } = params
	const uuidAttribute = UUID_REFERENCE_PAIRS[refTagName][0].attribute.uuid

	const result = await sourceQuery.findDescendants(scopeRef, {
		collect: refTagName,
	})
	const { [refTagName]: refs = [] } = result as { [K in Ref]: Scl.TrackedRecord<K>[] }

	const uuids = new Set<string>()
	for (const ref of refs) {
		const uuid = readAttribute({ record: ref, name: uuidAttribute, defaults: 'none' })
		if (uuid) uuids.add(uuid)
	}

	if (uuids.size === 0) return []
	// one read of the targets in the source and one of those the project holds already, whatever the number of uuids
	const uuidFilter = { uuid: [...uuids] } as unknown as Scl.AttributesValueObjectOf<Target>
	const sources = await sourceQuery.findByAttributes({
		tagName: targetTagName,
		attributes: uuidFilter,
	})
	const held = await tx.findByAttributes({ tagName: targetTagName, attributes: uuidFilter })
	const heldUuids = new Set(
		held.map((record) => readAttribute({ record, name: 'uuid', defaults: 'none' })),
	)

	const firstOfUuid = new Map<string, AnyTrackedRecord>()
	for (const source of sources) {
		const uuid = readAttribute({ record: source, name: 'uuid', defaults: 'none' })
		if (!firstOfUuid.has(uuid)) firstOfUuid.set(uuid, source)
	}
	const missing = [...firstOfUuid].flatMap(function notHeldNorCloned([uuid, source]) {
		return heldUuids.has(uuid) || alreadyCloned?.has(source.id) ? [] : [source]
	})

	// a store lists the references by record id: the targets follow the document's order
	const ordered = await sortInDocumentOrder(sourceQuery, { records: missing })
	return ordered.map(function refOf(record) {
		return { tagName: targetTagName, id: record.id } as Scl.Ref<Target>
	})
}

/**
 * Generic satellite-clone helper.
 *
 * Scans `scopeRef` descendants for `refTagName` elements, collects unique uuid
 * values (derived from the UUID_REFERENCE_PAIRS constant), skips records
 * already present in the target, clones each missing one under the parent
 * returned by `resolveTargetParent` (mirroring the source hierarchy).
 * UUID remapping is the caller's responsibility via `reference.applyUuidRemap` over the returned mappings.
 */
export async function cloneReferencedRecords<Ref extends RefTagName, Target extends TargetOf<Ref>>(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		scopeRef: Scl.Ref<Scl.AncestorsOf<Ref>>
		refTagName: Ref
		targetTagName: Target
		resolveTargetParent: ResolveTargetParent
		alreadyCloned?: ReadonlySet<string>
		omit?: OmitEntry<Config>[]
		/** Source records not cloned, with what they hold (record ids): see `cloneTree`. */
		leaveOut?: ReadonlySet<string>
	},
): Promise<Scl.CloneMapping[]> {
	const {
		sourceQuery,
		scopeRef,
		refTagName,
		targetTagName,
		resolveTargetParent,
		alreadyCloned,
		omit,
		leaveOut,
	} = params

	const missing = await findMissingReferencedRecords(tx, {
		sourceQuery,
		scopeRef,
		refTagName,
		targetTagName,
		alreadyCloned,
	})

	const cloneMappings: Scl.CloneMapping[] = []
	for (const ref of missing) {
		const targetParent = await resolveTargetParent(ref)
		const clone = await cloneTree(tx, { sourceQuery, ref, targetParent, omit, leaveOut })
		if (clone) cloneMappings.push(...clone.mappings)
	}
	return cloneMappings
}

// ── Config-driven bulk clone ─────────────────────────────────────────────────

/**
 * Clones all referenced targets for ref types derived from
 * `DESCENDANTS[scopeTagName] ∩ UUID_REFERENCE_PAIRS`, skipping those in `skip`.
 *
 * Each missing target is cloned under the parent returned by `resolveTargetParent`,
 * which mirrors the source hierarchy so satellites that live under a `Function` are
 * not flattened to `Substation`.
 *
 * Targets already present in the target tx are skipped (dedup via findMissingReferencedRecords).
 * UUID remapping is the caller's responsibility via `reference.applyUuidRemap` over the returned mappings.
 */
export async function cloneAllReferencedTargets(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		scopeTagName: Scl.ElementsOf
		scopeRef: Scl.Ref<Scl.ElementsOf>
		resolveTargetParent: ResolveTargetParent
		alreadyCloned?: ReadonlySet<string>
		skip?: ReadonlySet<string>
		omit?: OmitEntry<Config>[]
		/** Source records not cloned, with what they hold (record ids): see `cloneTree`. */
		leaveOut?: ReadonlySet<string>
	},
): Promise<Scl.CloneMapping[]> {
	const {
		sourceQuery,
		scopeTagName,
		scopeRef,
		resolveTargetParent,
		alreadyCloned,
		skip = new Set(),
		omit,
		leaveOut,
	} = params

	const refTags = ((DESCENDANTS[scopeTagName] ?? []) as readonly string[]).filter(
		(tag): tag is RefTagName => tag in UUID_REFERENCE_PAIRS && !skip.has(tag),
	)

	const cloneRefs = cloneReferencedRecords as CloneRefsFn

	const cloneMappings: Scl.CloneMapping[] = []
	for (const refTagName of refTags) {
		for (const pair of UUID_REFERENCE_PAIRS[refTagName]) {
			for (const targetTagName of pair.target) {
				const cloned = await cloneRefs(tx, {
					sourceQuery,
					scopeRef,
					refTagName,
					targetTagName: targetTagName as Scl.ElementsOf,
					resolveTargetParent,
					alreadyCloned,
					omit,
					leaveOut,
				})
				cloneMappings.push(...cloned)
			}
		}
	}
	return cloneMappings
}
