import { collectUuids } from './match-key'
import { readUpdateHolds } from './reference-retargets'

import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { compareFileIdentity } from '@/v2019C1/extensions/lifecycle/file-identity'
import { BARE_TUPLE_REFERRER_TAGS } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import {
	holdsOwnFileIdentity,
	readSclEdition,
} from '@/v2019C1/extensions/reference/transaction/source-file-edition'
import { isTopologyLevel, readAttribute } from '@/v2019C1/helpers'

import type { AcceptedIds } from './decide.types'
import type {
	ClassifyUnmatchedParams,
	ClassifyUnpairedReferenceParams,
	DeviceIdentity,
	DroppedElement,
	RemovalBase,
	ResolveRemovalBaseParams,
	UnmatchedClass,
	AssertSameDeviceParams,
	ReadDeviceIdentityParams,
} from './removal-base.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * What tells a dropped element from the project's own, for one report or apply — read once: the previous revision's
 * uuids are collected here, never per element. A previous revision whose Header names another file than the newer
 * revision's is refused: a wrong base never decides a removal. A newer revision whose Header names no file is not
 * checked: its elements' uuids are what it shares with its previous revision.
 */
export async function resolveRemovalBase(params: ResolveRemovalBaseParams): Promise<RemovalBase> {
	const { policy, sourceQuery, baseQuery } = params
	switch (policy.removalBase) {
		case 'none':
			return { kind: 'none' }
		case 'lineage':
			if (!baseQuery) return { kind: 'lineage' }
			await assertSameDevice({ sourceQuery, baseQuery })
			return { kind: 'template-base', query: baseQuery }
		case 'revision': {
			// a fork of the file itself: what the update holds, the scope of its re-targets
			const holds = params.target
				? await readUpdateHolds({ sourceQuery, target: params.target, within: params.within })
				: undefined
			const forkHolds = holds ? { holds } : {}
			if (!baseQuery) return { kind: 'no-revision', ...forkHolds }
			await assertSameFile({ sourceQuery, baseQuery })
			return { kind: 'revision', uuids: await collectDocumentUuids(baseQuery), ...forkHolds }
		}
		default:
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `resolveRemovalBase: unhandled removal base ${String(policy.removalBase satisfies never)}`,
			})
	}
}

/**
 * The removal base of the part of an IED update the pairing does not cover (the specification beside the IED): the
 * lineage tells what it loses, as for an update given no base.
 */
export function specificationRemovalBase(removalBase: RemovalBase): RemovalBase {
	return removalBase.kind === 'template-base' ? { kind: 'lineage' } : removalBase
}

/**
 * Classify an element of the project that matched no source element. Every place that decides a removal — the
 * report's diff and the apply's reconcile, of an element and of a shared satellite — reads this one predicate, so the
 * report lists what the apply removes.
 */
export function classifyUnmatched(params: ClassifyUnmatchedParams): UnmatchedClass {
	const { tagName, lineage, inSource, removalBase } = params
	if (inSource) return 'still-held'
	switch (removalBase.kind) {
		case 'lineage':
			// a level's lineage names the template level it was made from, not the template that placed it: another
			// template placed in a level of the unit carries one too, so a level the template does not hold is kept
			// unless its removal is accepted
			return isTopologyLevel(tagName) ? 'target-only' : 'removed'
		case 'revision':
			return removalBase.uuids.has(lineage) ? 'removed' : 'target-only'
		case 'template-base': {
			// the pairing of the base tells: the newer version dropped what the base held; what the base never held is
			// the project's own; what the base held and the newer version holds elsewhere is not this element's to remove.
			// Read by a part of the update the pairing does not cover (the specification beside an IED): the lineage tells
			const { pairing } = removalBase
			if (!pairing || params.instanceId === undefined) {
				if (params.instanceId !== undefined)
					return throwDialecteError('ASSERTION_FAILED', {
						detail:
							'classifyUnmatched: an element of the IED is classified by a template base with no pairing',
					})
				return isTopologyLevel(tagName) ? 'target-only' : 'removed'
			}
			if (pairing.removedByTheirs.has(params.instanceId)) return 'removed'
			return pairing.projectToBase.has(params.instanceId) ? 'still-held' : 'target-only'
		}
		case 'none':
		case 'no-revision':
			return 'target-only'
		default:
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `classifyUnmatched: unhandled removal base ${String(removalBase satisfies never)}`,
			})
	}
}

/**
 * Classify a reference of the project with no uuid of its own that no source reference pairs with, and that is not
 * another instance's link. The report's diff and the apply's reconcile both read it, so the report lists what the
 * apply removes:
 *  - an IED's data-flow reference (`BARE_TUPLE_REFERRER_TAGS`) is the project's own (`target-only`): nothing tells one
 *    the source dropped from one the project added, so it stays unless its removal is accepted;
 *  - any other (`FunctionRef`, `Terminal`, ...) is `removed`: the link goes when the source no longer holds it.
 */
export function classifyUnpairedReference(
	params: ClassifyUnpairedReferenceParams,
): Exclude<UnmatchedClass, 'still-held'> {
	return BARE_TUPLE_REFERRER_TAGS.has(params.tagName) ? 'target-only' : 'removed'
}

/**
 * Whether an apply removes an element the source no longer holds: a removal unless its group was skipped (every
 * removal when no gate is given), an element of the project's own only when its removal was accepted.
 */
export function acceptsRemoval(params: {
	change: Exclude<UnmatchedClass, 'still-held'>
	id: string
	accepted: AcceptedIds | undefined
}): boolean {
	const { change, id, accepted } = params
	switch (change) {
		case 'removed':
			return !accepted || accepted.instanceIds.has(id)
		case 'target-only':
			return accepted?.instanceIds.has(id) ?? false
		default:
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `acceptsRemoval: unhandled change ${String(change satisfies never)}`,
			})
	}
}

/** Remove the dropped elements the decisions accept (see {@link acceptsRemoval}), each once. */
export async function deleteDropped(
	tx: Core.Transaction<Config>,
	params: { dropped: readonly DroppedElement[]; accepted: AcceptedIds | undefined },
): Promise<void> {
	const { dropped, accepted } = params
	for (const { element, change } of dropped) {
		if (!acceptsRemoval({ change, id: element.id, accepted })) continue
		const live = await tx.any.getRecord(element)
		if (live) await tx.any.delete(element)
	}
}

/** Refuse a previous revision of another file: both Headers name their file, and the names differ. */
async function assertSameFile(params: {
	sourceQuery: Core.Query<Config>
	baseQuery: Core.Query<Config>
}): Promise<void> {
	const { sourceQuery, baseQuery } = params
	const identity = await compareFileIdentity({ query: sourceQuery, otherQuery: baseQuery })
	const { fileUuid, otherFileUuid: baseFileUuid, sameFile } = identity
	if (!fileUuid || !baseFileUuid || sameFile) return
	throwDialecteError(SCL_ERRORS.REVISION_BASE_OTHER_FILE, {
		meta: { reason: 'revision', fileUuid, baseFileUuid },
		detail: `the previous revision given names the file "${baseFileUuid}", the newer revision "${fileUuid}"`,
	})
}

/**
 * Refuse a base of another device than the newer version: when both Headers hold their own file uuid (an edition
 * that gives one) the names differ, else the device the IED of each (named like the source's, else its only IED) describes differs by manufacturer or type.
 */
async function assertSameDevice(params: AssertSameDeviceParams): Promise<void> {
	const { sourceQuery, baseQuery } = params
	// the source is an ICD or an IID: exactly one IED; the base may be a file of several, its IED named like the source's
	const sourceIeds = await sourceQuery.getRecordsByTagName('IED')
	if (sourceIeds.length > 1) {
		throwDialecteError(SCL_ERRORS.DEVICE_FILE_HOLDS_SEVERAL_IEDS, {
			meta: { iedNames: sourceIeds.map((ied) => readAttribute({ record: ied, name: 'name' })) },
			detail: `the device file holds ${sourceIeds.length} IEDs, an ICD or an IID holds one`,
		})
	}
	const sourceIedName = sourceIeds[0]
		? readAttribute({ record: sourceIeds[0], name: 'name' })
		: undefined
	const [source, base] = await Promise.all([
		readDeviceIdentity({ query: sourceQuery, iedName: sourceIedName }),
		readDeviceIdentity({ query: baseQuery, iedName: sourceIedName }),
	])
	if (source.fileUuid && base.fileUuid) {
		if (source.fileUuid === base.fileUuid) return
	} else if (
		source.manufacturer === base.manufacturer &&
		source.type === base.type &&
		(source.manufacturer || source.type)
	) {
		return
	}
	throwDialecteError(SCL_ERRORS.REVISION_BASE_OTHER_FILE, {
		meta: {
			reason: 'template-base',
			fileUuid: source.fileUuid,
			baseFileUuid: base.fileUuid,
			manufacturer: source.manufacturer,
			type: source.type,
			baseManufacturer: base.manufacturer,
			baseType: base.type,
		},
		detail: `the version given as the base describes another device than the newer version`,
	})
}

/** What names the device a document describes: its file uuid when its edition gives one, the manufacturer and type of its IED named like the source's (else its only IED). */
async function readDeviceIdentity(params: ReadDeviceIdentityParams): Promise<DeviceIdentity> {
	const { query, iedName } = params
	const [root] = await query.getRecordsByTagName('SCL')
	const [header] = await query.getRecordsByTagName('Header')
	const ieds = await query.getRecordsByTagName('IED')
	// by the identity the pairing has (the name), else the file's only IED: never by position
	const ied =
		ieds.find(
			(candidate) => iedName && readAttribute({ record: candidate, name: 'name' }) === iedName,
		) ?? (ieds.length === 1 ? ieds[0] : undefined)
	const ownIdentity = root !== undefined && holdsOwnFileIdentity(readSclEdition(root))
	return {
		fileUuid:
			ownIdentity && header
				? readAttribute({ record: header, name: 'uuid' }) || undefined
				: undefined,
		manufacturer: ied
			? readAttribute({ record: ied, name: 'manufacturer' }) || undefined
			: undefined,
		type: ied ? readAttribute({ record: ied, name: 'type' }) || undefined : undefined,
	}
}

/** Every uuid an element of a document carries. */
async function collectDocumentUuids(query: Core.Query<Config>): Promise<ReadonlySet<string>> {
	const uuids = new Set<string>()
	const [root] = await query.getRecordsByTagName('SCL')
	const tree = root ? await query.any.getTree(root) : undefined
	if (tree) await collectUuids(query, { node: tree, out: uuids })
	return uuids
}
