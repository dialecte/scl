import { OBJECT_REFERENCE_NAMING_ATTRIBUTES, VALUE_TAG } from './object-reference-values.constants'
import { readAncestries } from './tuple-names'

import { toRawRecord } from '@dialecte/core/helpers'

import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { readAttribute } from '@/v2019C1/helpers'
import {
	hasAttributeChange,
	objectReferenceValueUpdates,
	rewriteObjectReference,
} from '@/v2019C1/hooks/shared'
import { addressOf, renamesBetween } from '@/v2019C1/hooks/shared/object-reference-address'

import type { FirstAndLast, NamedElement } from './object-reference-values.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	ObjectReferenceCandidate,
	ObjectReferenceRename,
} from '@/v2019C1/hooks/shared/object-reference-rewrite.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The object reference values naming an IED, a logical device, a logical node or a control block the transaction renamed
 * follow its new name, in every IED of the document (see `objectReferenceValueUpdates` for the values that do). Every
 * rename of the transaction is gathered once, from the names each element was first seen with in it (as created, or
 * before its first update) to those it is left with, so a placement creating an IED `TEMPLATE` and numbering it, or
 * several renames at once (an IED and its logical node), move each value once.
 *
 * - An IED renamed moves the names of its logical devices that start with its name (`P1LD0` -> `P9LD0`), a logical
 *   device named by its `ldName` keeping that one; a value naming it from inside (`@LD0/...`) has no IED name to move.
 * - A logical device renamed (`inst`, `ldName`) moves its names, and its `@inst` in the values of its own IED.
 * - A logical node (`prefix`, `lnClass`, `inst`) or a control block (`name`) renamed moves the names below its logical
 *   device the same way, the data path after it kept (`P1LD0/Q0XCBR1.Pos.stVal` -> `P1LD0/Q1XCBR1.Pos.stVal`).
 *
 * While another IED goes by the name the renamed element's IED had (a copy not renamed yet, a placement beside an IED
 * still named `TEMPLATE`), only the values of that IED move: the others may as well name the other IED. A clone created
 * under its final name is no rename: whoever names it calls `objectReferenceValueUpdates` with its own renames.
 * Moves are not followed: an element moved and renamed in one transaction has its former names read under its new
 * parent. A value by uuid replacing only the logical device (`#UID<uuid>/Q0XCBR1.Pos`) keeps the names written after it.
 *
 * Perf: nothing is read without a rename; then one level-a-time read of the renamed elements' ancestries, one walk to the
 * logical devices of the renamed IEDs, one lookup of the IEDs holding their former names, one read of the values by
 * tag, the ancestries of those whose text names a renamed element, and the template's types once.
 */
export async function followObjectReferenceValuesAtCommit(params: {
	operations: ReadonlyArray<Scl.Operation>
	query: Core.Query<Config>
}): Promise<Scl.Operation[]> {
	const { operations, query } = params
	const seen = foldFirstAndLast({ operations })
	const renamed = [...seen.values()].filter(isRenamed)
	if (renamed.length === 0) return []

	const elements = await readNamedElements(query, { renamed, seen })
	const renames = await readRenames(query, { elements, seen })
	if (renames.length === 0) return []
	const candidates = await readCandidates(query, { renames })
	if (candidates.length === 0) return []
	const types = await readValueTypes(query)
	return objectReferenceValueUpdates({ candidates, renames, types })
}

/** Each record the operations leave, as first seen in the transaction and as left; a deleted one left out. */
function foldFirstAndLast(params: {
	operations: ReadonlyArray<Scl.Operation>
}): Map<string, FirstAndLast> {
	const seen = new Map<string, FirstAndLast>()
	for (const operation of params.operations) {
		if (operation.status === 'deleted') {
			seen.delete(operation.oldRecord.id)
			continue
		}
		const last = operation.newRecord as AnyRawRecord
		const known = seen.get(last.id)
		const first = operation.status === 'created' ? last : (operation.oldRecord as AnyRawRecord)
		seen.set(last.id, { first: known?.first ?? first, last })
	}
	return seen
}

/** Whether the transaction changed a name an object reference value may give the record. */
function isRenamed({ first, last }: FirstAndLast): boolean {
	const names = OBJECT_REFERENCE_NAMING_ATTRIBUTES.get(last.tagName)
	return (
		names !== undefined &&
		hasAttributeChange({
			oldRecord: first as Scl.RawRecord<Scl.ElementsOf>,
			newRecord: last as Scl.RawRecord<Scl.ElementsOf>,
			names,
		})
	)
}

/**
 * The elements whose names moved, with the records above them: each renamed one but an IED, and the logical devices of
 * each renamed IED (their names start with it).
 */
async function readNamedElements(
	query: Core.Query<Config>,
	params: { renamed: readonly FirstAndLast[]; seen: ReadonlyMap<string, FirstAndLast> },
): Promise<NamedElement[]> {
	const { renamed, seen } = params
	const ieds = renamed.filter(({ last }) => last.tagName === 'IED').map(({ last }) => last)
	const below = renamed.filter(({ last }) => last.tagName !== 'IED')
	const ancestries =
		below.length > 0
			? await readAncestries({ records: below.map(({ last }) => last), query })
			: new Map<string, AnyRawRecord[]>()
	const devicesByIed =
		ieds.length > 0
			? await query.findDescendantsOfEach(
					ieds.map((ied) => ({ tagName: 'IED', id: ied.id }) as Scl.Ref<'IED'>),
					{ collect: 'LDevice' },
				)
			: []
	const devices = ieds.flatMap((ied, position) =>
		(devicesByIed[position]?.LDevice ?? []).map(function deviceOfRenamedIed(device) {
			const last = toRawRecord(device) as AnyRawRecord
			return { first: seen.get(last.id)?.first ?? last, last, ancestry: [ied] }
		}),
	)
	const elements = below.map((element) => ({
		...element,
		ancestry: ancestries.get(element.last.id) ?? [],
	}))
	return [...elements, ...devices]
}

/**
 * The names each element moves from and to: before, from the names it and the records above it were first seen with;
 * after, from those they are left with. A name left as it was moves nothing. Whether another IED went by the name of the
 * element's IED is judged on the names the IEDs were first seen with too, so names shifted or swapped among IEDs in one
 * transaction move the values of every IED.
 */
async function readRenames(
	query: Core.Query<Config>,
	params: { elements: readonly NamedElement[]; seen: ReadonlyMap<string, FirstAndLast> },
): Promise<ObjectReferenceRename[]> {
	const { elements, seen } = params
	const held = elements.filter(({ ancestry }) => ancestry[0]?.tagName === 'IED')
	if (held.length === 0) return []
	const formerIedNames = [
		...new Set(
			held.map(({ ancestry }) => readName({ record: firstOf({ record: ancestry[0], seen }) })),
		),
	]
	const holders = await query.findByAttributes({
		tagName: 'IED',
		attributes: { name: formerIedNames },
	})
	// an IED holds a former name when it was first seen with it: one the transaction renamed away from it is found
	// among the records it wrote, one holding it still by the lookup
	const written = [...seen.values()].flatMap(({ first }) =>
		first.tagName === 'IED' ? [first] : [],
	)
	const looked = holders.map((holder) => toRawRecord(holder) as AnyRawRecord)
	const formerHolders = [
		...new Map([...looked, ...written].map((record) => [record.id, record])).values(),
	].map(function formerNameOf(record) {
		return { id: record.id, name: readName({ record: firstOf({ record, seen }) }) }
	})
	return held.flatMap(function renamesOfElement({ first, last, ancestry }) {
		const [ied] = ancestry
		const before = addressOf({
			record: first,
			ancestry: ancestry.map((record) => firstOf({ record, seen })),
		})
		const after = addressOf({ record: last, ancestry })
		if (!before || !after) return []
		const formerName = readName({ record: firstOf({ record: ied, seen }) })
		const shared = formerHolders.some(
			(holder) => holder.id !== ied.id && holder.name === formerName,
		)
		return renamesBetween({ before, after, iedId: ied.id, shared })
	})
}

/** A record as the transaction first saw it, the record itself when the transaction did not write it. */
function firstOf(params: {
	record: AnyRawRecord
	seen: ReadonlyMap<string, FirstAndLast>
}): AnyRawRecord {
	return params.seen.get(params.record.id)?.first ?? params.record
}

/** The values whose text names a renamed element, with the records above each, from its IED down. */
async function readCandidates(
	query: Core.Query<Config>,
	params: { renames: readonly ObjectReferenceRename[] },
): Promise<ObjectReferenceCandidate[]> {
	// the IED of a value is not known yet: every rename is tried, the IED each applies in checked on the candidates
	const anywhere = params.renames.map(({ from, to }) => ({ from, to }))
	const values = await query.getRecordsByTagName(VALUE_TAG)
	const named = values.flatMap(function namesARenamedElement(tracked) {
		const value = toRawRecord(tracked) as AnyRawRecord
		const rewritten = rewriteObjectReference({
			value: value.value,
			renames: anywhere,
			iedId: undefined,
		})
		return rewritten === undefined ? [] : [value]
	})
	if (named.length === 0) return []
	const ancestries = await readAncestries({ records: named, query })
	return named.map((value) => ({ value, ancestry: ancestries.get(value.id) ?? [] }))
}

function readName(params: { record: AnyRawRecord | undefined }): string {
	const { record } = params
	return record ? readText({ record, name: 'name' }) : ''
}

/** An attribute as written, `''` when absent. */
function readText(params: { record: AnyRawRecord; name: string }): string {
	return readAttribute({ record: params.record, name: params.name, defaults: 'none' }) ?? ''
}
