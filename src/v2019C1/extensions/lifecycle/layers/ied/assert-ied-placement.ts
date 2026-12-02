import {
	FILE_IDENTITY_TAGS,
	HELD_ELEMENT_RANK,
	IED_PLACED_WITH_ITS_FILE,
	LANDED_ON_TAGS,
	UNPLACED_IED_FILE_TYPES,
} from './ied-placement.constants'
import { instanceFileKind } from './instance-file'
import { planPlacementReferences } from './placement-references'
import { readIedCommunication } from './read-ied-communication'

import { NAME_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { findInstancesByTemplateUuid } from '@/v2019C1/extensions/lifecycle/instance'
import { isRefused, orThrowRefusal, refuse } from '@/v2019C1/extensions/lifecycle/refusal'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { readDocumentFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'
import { IED_ROOT_TAG } from '@/v2019C1/extensions/lifecycle/source-root/source-root.constants'
import { buildElementPath } from '@/v2019C1/extensions/reference/query/build'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	AssertIedPlacementParams,
	FindHeldPlacedElementParams,
	HeldElement,
	IedSource,
	ReadPlacedRecordsParams,
	UuidRecord,
	UuidRecordsOfParams,
} from './assert-ied-placement.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'
import type * as Core from '@dialecte/core'

/**
 * Refuse, before anything is read further, an IED placement the report and the apply do not offer, with
 * `OPTION_NOT_AVAILABLE`: the IED of a template ISD or of an ICD is placed as a new IED, the IED of an ISD instance file
 * as a fork only, keeping its identity, and into a project only a first placement (another version of an open ISD
 * updates it, see `resolveIedScenario`).
 *  - an IED read from an SCD: `meta: { option: 'source', value: 'scd' }`;
 *  - the IED of an instance file placed other than as a fork, keeping its identity: an ISD instance (an ISD whose IED
 *    is not named `SPECIFICATION`), `meta: { option: 'source', value: 'isd-instance' }`; an IID, `value: 'iid'`;
 *  - `template` or `fork` finding the IED already in the project (an IED carrying its uuid as lineage, or as its own
 *    uuid for a fork): `meta: { option: 'scenario', value }`. `instantiate` places a new IED whatever the project holds;
 *  - a fork whose IED or what it places with it the project holds any element of by its uuid, whatever kind of element
 *    holds that uuid there: `meta: { option: 'scenario', value: 'fork', held: { tagName, path } }`, `held` naming the
 *    project's element holding it. What a fork places with its IED: the specification an ISD carries beside it (its
 *    substation section); for another file (an IID), the IED's connections only. A fork keeps the
 *    file's uuids: placed beside what the project holds, it would hold one uuid twice; what the project holds of it is
 *    an update, never a placement beside it.
 */
export async function assertIedPlacementOffered(
	query: Core.Query<Config>,
	params: AssertIedPlacementParams,
): Promise<void> {
	const answer = await checkIedPlacement(query, params)
	orThrowRefusal(answer)
}

/** The refusal `assertIedPlacementOffered` throws, as data; `undefined` when the placement is offered. */
export async function checkIedPlacement(
	query: Core.Query<Config>,
	params: AssertIedPlacementParams,
): Promise<Refused | undefined> {
	const { scenario, operation } = params
	const source = await checkIedSource(params)
	if (isRefused(source)) return source
	const icdIsFull = await checkIcdHoldsOneIed(query, { operation })
	if (icdIsFull) return icdIsFull
	const { matchesInstances, matchKey } = scenarioPolicy({ scenario })
	if (!matchesInstances) return undefined
	const matched = await findInstancesByTemplateUuid(query, {
		tagName: IED_ROOT_TAG,
		sourceUuid: source.uuid,
		matchKey,
	})
	if (matched.length > 0)
		return refuse({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'already-in-project',
			meta: { option: 'scenario', value: scenario },
			detail: `${operation}: "${scenario}" finds the IED in the project: into a project, only a first placement is offered`,
		})
	if (scenario !== 'fork') return undefined
	const held = await findHeldPlacedElement(query, { ...params, iedName: source.name })
	if (!held) return undefined
	return refuse({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'already-in-project',
		meta: { option: 'scenario', value: scenario, held },
		detail: `${operation}: "${scenario}" finds in the project the ${held.tagName} ${held.path ?? ''} holding a uuid of the IED or of its specification: into a project, only a first placement is offered`,
	})
}

/**
 * The refusal of an IED placed into an open ICD that already holds its IED, with `OPTION_NOT_AVAILABLE`
 * (`meta: { option: 'target', value: 'icd' }`): an ICD holds exactly one IED (IEC 61850-6, the ICD's IED section).
 * Another version of the ICD updates that IED, see `resolveIedScenario`.
 */
async function checkIcdHoldsOneIed(
	query: Core.Query<Config>,
	params: Pick<AssertIedPlacementParams, 'operation'>,
): Promise<Refused | undefined> {
	if ((await readDocumentFileType(query)) !== 'ICD') return undefined
	if ((await query.getRecordsByTagName(IED_ROOT_TAG)).length === 0) return undefined
	return refuse({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'target-holds-one-ied',
		meta: { option: 'target', value: 'icd' },
		detail: `${params.operation}: an ICD holds exactly one IED, the open ICD holds it: another version of the file updates it, a placement would add a second`,
	})
}

/**
 * The refusal of a source an IED is not read from yet, with `OPTION_NOT_AVAILABLE` (`meta: { option: 'source', value }`):
 * an SCD (`'scd'`), an instance file other than as a fork (`'isd-instance'`, `'iid'`). Otherwise the source IED's name
 * and uuid, read once.
 */
export async function checkIedSource(
	params: AssertIedPlacementParams,
): Promise<IedSource | Refused> {
	const { sourceQuery, iedRef, scenario, fileType, operation } = params
	if (fileType && UNPLACED_IED_FILE_TYPES.has(fileType))
		return refuse({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'source-not-read',
			meta: { option: 'source', value: fileType.toLowerCase() },
			detail: `${operation}: an IED read from an ${fileType} is not placed yet, only one of an ISD, an ICD or an IID`,
		})
	const { name, uuid } = await sourceQuery.getAttributes(iedRef)
	const instanceFile = instanceFileKind({ fileType, iedName: name })
	if (instanceFile && scenario !== 'fork')
		return refuse({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'instance-file-not-fork',
			meta: { option: 'source', value: instanceFile },
			detail: `${operation}: the IED of an instance file (${fileType}, named "${name}") keeps its identity: it is placed as a fork only`,
		})
	return { name, uuid }
}

/**
 * The element of the project holding, under any tag, a uuid the placement keeps: one the source file gives an element
 * it writes (`readPlacedRecords`: its IED, its connections, an ISD's specification, a subnetwork it adds). The file's
 * own `Header` is no element placed. A subnetwork lands on the project's subnetwork of its uuid, lineage or name, so a
 * project `SubNetwork` holding the uuid of the source's subnetwork is that subnetwork, no clash (`LANDED_ON_TAGS`); any
 * other element holding it is. Several held: the one of the highest-ranked tag (`HELD_ELEMENT_RANK`), then of the
 * smallest uuid, with its path. One collect of each document (read by tag), one path read.
 */
async function findHeldPlacedElement(
	query: Core.Query<Config>,
	params: FindHeldPlacedElementParams,
): Promise<HeldElement | undefined> {
	const placedRecords = await readPlacedRecords(query, params)
	const sourceRecords = uuidRecordsOf({ records: placedRecords, leaveOut: FILE_IDENTITY_TAGS })
	const placedTags = new Map(sourceRecords.map(({ uuid, ref }) => [uuid, ref.tagName] as const))
	if (placedTags.size === 0) return undefined
	const projectRoot = await query.getRoot()
	const projectFound = await query.findDescendants(projectRoot)
	const projectRecords = uuidRecordsOf({
		records: Object.values(projectFound).flat(),
		leaveOut: new Set(),
	})
	const [first] = projectRecords
		.filter(function clashes({ uuid, ref }) {
			const sourceTag = placedTags.get(uuid)
			if (!sourceTag) return false
			return !(LANDED_ON_TAGS.has(sourceTag) && ref.tagName === sourceTag)
		})
		.sort(byRankThenUuid)
	if (!first) return undefined
	const elementPath = await buildElementPath(query, first.ref)
	return { tagName: first.ref.tagName, path: elementPath?.path }
}

/** The order the held elements are told in: the tag's rank (unranked last), then the uuid. */
function byRankThenUuid(left: UuidRecord, right: UuidRecord): number {
	return rankOf(left) - rankOf(right) || left.uuid.localeCompare(right.uuid)
}

/** The rank of a held element's tag: its place in `HELD_ELEMENT_RANK`, an unranked tag last. */
function rankOf(record: UuidRecord): number {
	const index = HELD_ELEMENT_RANK.indexOf(record.ref.tagName)
	return index === -1 ? HELD_ELEMENT_RANK.length : index
}

/**
 * The records of the source a fork places: the whole file for one placed with what it carries beside its IED (an ISD);
 * else what `readIedPlacementRecords` reads, but what the placement does not write: the records its reference cut leaves
 * out (`planPlacementReferences`), and a `SubNetwork` landing on the project's subnetwork of its name (the project's
 * stays, the file's is not written). Reads the project's subnetworks once.
 */
async function readPlacedRecords(
	query: Core.Query<Config>,
	params: ReadPlacedRecordsParams,
): Promise<Core.AnyRawRecord[]> {
	const { sourceQuery, iedRef, fileType } = params
	if (!fileType || IED_PLACED_WITH_ITS_FILE.has(fileType)) {
		const root = await sourceQuery.getRoot()
		const found = await sourceQuery.findDescendants(root)
		return Object.values(found).flat()
	}
	const records = await readIedPlacementRecords(params)
	const cut = await planPlacementReferences({
		sourceQuery,
		destinationQuery: query,
		iedRef,
		fileType,
	})
	const projectSubNetworks = await query.getRecordsByTagName('SubNetwork')
	const heldNames = new Set(
		projectSubNetworks.map((record) => readAttribute({ record, name: NAME_ATTRIBUTE })),
	)
	return records.filter(function isWritten(record) {
		if (cut?.leaveOut.has(record.id)) return false
		const landsOnHeld =
			record.tagName === ('SubNetwork' satisfies Scl.ElementsOf) &&
			heldNames.has(readAttribute({ record, name: NAME_ATTRIBUTE }))
		return !landsOnHeld
	})
}

/**
 * The IED of a source file with its subtree, its connections (`readIedCommunication`: each `ConnectedAP` of its access
 * points, with what it holds) and the `SubNetwork`s holding them: the file's process part, its other IEDs and their
 * connections are not placed.
 */
async function readIedPlacementRecords(
	params: ReadPlacedRecordsParams,
): Promise<Core.AnyRawRecord[]> {
	const { sourceQuery, iedRef, iedName } = params
	const { connections } = await readIedCommunication(sourceQuery, { iedRef, iedName })
	const roots = [
		iedRef,
		...[...connections].map((id) => ({ tagName: 'ConnectedAP' satisfies Scl.ElementsOf, id })),
	]
	const records = await sourceQuery.any.getRecords(roots)
	const below = await sourceQuery.any.findDescendantsOfEach(roots)
	const placed = records.flatMap((record) => (record ? [record] : []))
	const subNetworkRefs = placed.flatMap((record) =>
		record.tagName === ('ConnectedAP' satisfies Scl.ElementsOf) && record.parent
			? [record.parent]
			: [],
	)
	const subNetworks = await sourceQuery.any.getRecords(subNetworkRefs)
	return [
		...placed,
		...below.flatMap((found) => Object.values(found).flat()),
		...subNetworks.flatMap((record) => (record ? [record] : [])),
	]
}

/** The records carrying a uuid, but those of the tags left out. Pure. */
function uuidRecordsOf(params: UuidRecordsOfParams): UuidRecord[] {
	return params.records.flatMap(function uuidRecordOf(record) {
		if (params.leaveOut.has(record.tagName)) return []
		const uuid = readAttribute({ record, name: 'uuid' })
		const ref = { tagName: record.tagName, id: record.id } as Scl.Ref<Scl.ElementsOf>
		return uuid ? [{ uuid, ref }] : []
	})
}
