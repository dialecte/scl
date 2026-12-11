import { followCarriedNames } from './follow-carried-names'
import { isExternalInput } from './input-proposals'
import { placeIedCommunication } from './place-ied-communication'
import { readIedCommunications } from './read-ied-communication'
import { settlePlacedIed } from './settle-placed-ied'

import { toRef } from '@dialecte/core/helpers'

import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants'
import { NAME_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG, LOGICAL_NODE_TAGS } from '@/v2019C1/constants/element-tags.constants'
import { importTypes } from '@/v2019C1/extensions/data-model/transaction'
import { SUBSCRIBED_INPUT_TAG } from '@/v2019C1/extensions/lifecycle/layers/ied/other-ied-impacts.constants'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import { readAttribute } from '@/v2019C1/helpers'
import { UUID_ATTRIBUTE } from '@/v2019C1/hooks/before-commit/moves.constants'

import type { PlacedCarriedIed } from './follow-carried-names.types'
import type {
	ClonedCarriedIeds,
	CloneCarriedIedPlacementParams,
	ReleaseExternalInputsParams,
	SettleCarriedIedsParams,
} from './place-carried-ieds.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { LogicalNodeRecord } from '@/v2019C1/extensions/data-model/transaction/import-types.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The clone step of placing the IEDs a substation template carries, under the policy of the placement carrying them (no
 * file-type gate, no specification of their own): each IED whole under the project's root, its access points'
 * connections poured into the project's Communication one IED at a time (a second IED on a subnetwork the first brought
 * joins it, never a second subnetwork of the name), then one type closure for all their logical nodes. What it wrote keeps
 * the template's identity: the caller finalizes it with the rest of the placement, in one identity pass.
 */
export async function cloneCarriedIedPlacement(
	tx: Core.Transaction<Config>,
	params: CloneCarriedIedPlacementParams,
): Promise<ClonedCarriedIeds> {
	const { sourceQuery, ieds, anchor, policy } = params
	const placed: PlacedCarriedIed[] = []
	const redirectMappings: RedirectMapping[] = []
	if (ieds.length === 0) return { placed, cloneMappings: [], redirectMappings }
	// the source Communication read once for every IED; each is poured on its own, against what the earlier ones wrote
	const descriptions = await readIedCommunications(sourceQuery, {
		ieds: ieds.map(({ iedRef, sourceName }) => ({ iedRef, iedName: sourceName })),
	})
	for (const [
		at,
		{ iedRef: ied, sourceName, name, leaveOut, connectionLandings, leftOut },
	] of ieds.entries()) {
		// written under the name it takes: no rename of it is staged, nothing follows a name it never had
		const { record, cloneMappings } = await deep(tx, {
			sourceQuery,
			ref: ied,
			targetParent: anchor,
			withTypes: false,
			attributes: new Map([[ied.id, { [NAME_ATTRIBUTE]: name }]]),
			leaveOut,
		})
		const communication = await placeIedCommunication(tx, {
			sourceQuery,
			iedRef: ied,
			anchor,
			matchKey: policy.matchKey,
			placeholderLineages: params.placeholderLineages,
			iedName: name,
			description: descriptions[at],
			connectionLandings,
			leftOut,
		})
		redirectMappings.push(...communication.redirectMappings)
		placed.push({
			source: ied,
			placed: { tagName: IED_TAG, id: record.id },
			sourceName,
			name,
			cloneMappings,
			connections: communication.cloneMappings,
		})
	}
	const iedMappings = placed.flatMap((ied) => ied.cloneMappings)
	await importCarriedTypes(tx, { ...params, cloneMappings: iedMappings })
	return {
		placed,
		cloneMappings: [...iedMappings, ...placed.flatMap((ied) => ied.connections)],
		redirectMappings,
	}
}

/**
 * The settle step, once the whole placement's identity is final: each IED, in the template's order (cloned under its
 * final name), its connections bound and named, the template recorded; then what names a carried
 * IED by name follows its new name (`followCarriedNames`); then the inputs from IEDs not carried released, those the
 * consumer binds bound.
 */
export async function settleCarriedIeds(
	tx: Core.Transaction<Config>,
	params: SettleCarriedIedsParams,
): Promise<void> {
	const { sourceQuery, fileType, policy, placed } = params
	if (placed.length === 0) return
	for (const ied of placed) {
		await settlePlacedIed(tx, {
			sourceQuery,
			sourceName: ied.sourceName,
			fileType,
			policy,
			placed: ied.placed,
			connections: ied.connections,
		})
	}
	await followCarriedNames(tx, { sourceQuery, placed, cloneMappings: params.cloneMappings })
	await releaseExternalInputs(tx, {
		sourceQuery,
		placed,
		inputBindings: params.inputBindings,
	})
}

/** One type closure for the logical nodes of every IED cloned, their `lnType` repointed through the clone mappings. */
async function importCarriedTypes(
	tx: Core.Transaction<Config>,
	params: CloneCarriedIedPlacementParams & { cloneMappings: Scl.CloneMapping[] },
): Promise<void> {
	const { sourceQuery, cloneMappings } = params
	const cloned = new Set(cloneMappings.map(({ source }) => source.id))
	const below = await sourceQuery.findDescendantsOfEach(
		params.ieds.map((ied) => ied.iedRef),
		{
			collect: [...LOGICAL_NODE_TAGS],
		},
	)
	const records = below
		.flatMap(({ LN = [], LN0 = [] }) => [...LN, ...LN0])
		.filter((record) => cloned.has(record.id)) as LogicalNodeRecord[]
	if (records.length === 0) return
	await importTypes(tx, {
		sourceQuery,
		records,
		cloneMappings,
		keepNameTypesFrom: params.keepNameTypesFrom,
	})
}

/**
 * The inputs of the carried IEDs naming an IED the placement does not carry: their names kept, every uuid the template
 * gave them cleared (the element it names is not placed with them, whatever the template holds); those the consumer binds
 * (`inputBindings`) take the uuid of the project element chosen for each of their pairs instead.
 */
async function releaseExternalInputs(
	tx: Core.Transaction<Config>,
	params: ReleaseExternalInputsParams,
): Promise<void> {
	const { sourceQuery, placed } = params
	const carriedNames = new Set(placed.map((ied) => ied.sourceName))
	const inputs = placed.flatMap((ied) =>
		ied.cloneMappings.filter(({ target }) => target.tagName === SUBSCRIBED_INPUT_TAG),
	)
	if (inputs.length === 0) return
	const sources = await sourceQuery.getRecords(inputs.map(({ source }) => source))
	const external = inputs.filter(function namesIedNotCarried(_input, at) {
		const source = sources[at]
		return source ? isExternalInput({ input: source as AnyRawRecord, carriedNames }) : false
	})
	if (external.length === 0) return
	const chosen = external.flatMap(({ source }) => params.inputBindings?.get(source.id ?? '') ?? [])
	const candidates = await tx.getRecords(
		chosen.map((candidate) => toRef(candidate)) as Scl.Ref<Scl.ElementsOf>[],
	)
	const uuidById = new Map(
		candidates.flatMap((candidate) => {
			const uuid = candidate
				? readAttribute({ record: candidate, name: UUID_ATTRIBUTE, defaults: 'none' })
				: undefined
			return candidate && uuid
				? [[candidate.id, { tagName: candidate.tagName, uuid }] as const]
				: []
		}),
	)
	for (const { source, target } of external) {
		const bound = (params.inputBindings?.get(source.id ?? '') ?? []).flatMap((candidate) => {
			const found = uuidById.get(toRef(candidate).id ?? '')
			return found ? [found] : []
		})
		const attributes = Object.fromEntries(
			TUPLE_REFERENCE_PAIRS.ExtRef.map((pair) => [
				pair.attribute.uuid,
				bound.find((candidate) => (pair.target as readonly string[]).includes(candidate.tagName))
					?.uuid,
			]),
		)
		await tx.update(target as Scl.Ref<'ExtRef'>, { attributes })
	}
}
