import { toRef } from '@dialecte/core/helpers'

import { SPECIFIED_IED_NAME_ATTRIBUTE, TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants'
import { LOGICAL_DEVICE_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { readAttribute } from '@/v2019C1/helpers'
import { DEVICE_INST_ATTRIBUTE } from '@/v2019C1/hooks/before-commit/moves.constants'
import { VALUE_TAG } from '@/v2019C1/hooks/before-commit/object-reference-values.constants'
import { readAncestries } from '@/v2019C1/hooks/before-commit/tuple-names'
import { objectReferenceValueUpdates, rewriteObjectReference } from '@/v2019C1/hooks/shared'
import { namesOnlyIedWrite } from '@/v2019C1/hooks/shared/names-only-ied-rename'

import type {
	CarriedRename,
	FollowCarriedNamesParams,
	FollowNamesOnlyParams,
	FollowObjectReferenceValuesParams,
	NamesOnlyUpdate,
	NamesOnlyUpdateParams,
} from './follow-carried-names.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TupleReferencePair } from '@/v2019C1/constants'
import type { ObjectReferenceRename } from '@/v2019C1/hooks/shared/object-reference-rewrite.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * What the placement cloned naming a carried IED by its name follows the name the IED's copy took (numbered, or chosen
 * by the consumer), whatever else the project holds by the template's name: the commit cannot tell, an IED of the
 * project going by the same name. Read from the template, so a value moved already is not moved twice:
 * - a tuple reference with no uuid naming the IED (an input, an `IEDName`, a `ClientLN`, an LNode);
 * - an LNode's specification naming it (`LNodeSpecNaming@sIedName`): the specification IED it names is the copy;
 * - an object reference value of a carried IED naming one of its logical devices by the IED's name.
 * A reference with a uuid follows the element its uuid names at the commit. Nothing is read when no IED changed name.
 */
export async function followCarriedNames(
	tx: Core.Transaction<Config>,
	params: FollowCarriedNamesParams,
): Promise<void> {
	const { sourceQuery, placed, cloneMappings } = params
	const renames = placed.flatMap(function renameOf(ied): CarriedRename[] {
		const { sourceName: from, name: to } = ied
		return from && to && from !== to ? [{ placed: ied, from, to }] : []
	})
	if (renames.length === 0) return
	const named = cloneMappings.filter(
		({ target }) =>
			target.tagName === 'LNodeSpecNaming' || Object.hasOwn(TUPLE_REFERENCE_PAIRS, target.tagName),
	)
	await followNamesOnly(tx, { sourceQuery, named, renames })
	await followObjectReferenceValues(tx, { renames, placed })
}

/** The specified namings and the tuple references with no uuid the placement cloned naming a renamed IED, written anew. */
async function followNamesOnly(
	tx: Core.Transaction<Config>,
	params: FollowNamesOnlyParams,
): Promise<void> {
	const { sourceQuery, named, renames } = params
	if (named.length === 0) return
	const sources = await sourceQuery.getRecords(named.map(({ source }) => source))
	for (const [at, { target }] of named.entries()) {
		const source = sources[at]
		if (!source) continue
		const update = namesOnlyUpdate({ record: source as AnyRawRecord, renames })
		if (update) await tx.update(target, update)
	}
}

/** What a cloned record naming a renamed IED by name only writes, read on its template record; none when it names none. */
function namesOnlyUpdate(params: NamesOnlyUpdateParams): NamesOnlyUpdate | undefined {
	const { record, renames } = params
	if (record.tagName === 'LNodeSpecNaming') {
		const specified = readAttribute({
			record,
			name: SPECIFIED_IED_NAME_ATTRIBUTE,
			defaults: 'none',
		})
		const rename = renames.find(({ from }) => from === specified)
		return rename ? { attributes: { [SPECIFIED_IED_NAME_ATTRIBUTE]: rename.to } } : undefined
	}
	const pairs = TUPLE_REFERENCE_PAIRS[record.tagName as keyof typeof TUPLE_REFERENCE_PAIRS] as
		| readonly TupleReferencePair[]
		| undefined
	if (!pairs) return undefined
	for (const { from, to } of renames) {
		const write = namesOnlyIedWrite({ record, pairs, oldName: from, newName: to })
		if (!write) continue
		return write.value === undefined
			? { attributes: write.attributes as Record<string, string> }
			: { value: write.value }
	}
	return undefined
}

/**
 * The object reference values of the carried IEDs naming a logical device of a renamed one by its IED's name (the IED's
 * name then the device's `inst`) moved to its new name: in any carried IED, never in the project's (the template's
 * names mean the copies). The cloned values read once, the template's types once, only when one names a renamed device.
 */
async function followObjectReferenceValues(
	tx: Core.Transaction<Config>,
	params: FollowObjectReferenceValuesParams,
): Promise<void> {
	const { renames, placed } = params
	const devices = renames.flatMap(({ placed: ied, from, to }) =>
		ied.cloneMappings
			.filter(({ target }) => target.tagName === LOGICAL_DEVICE_TAG)
			.map(({ target }) => ({ target, from, to })),
	)
	const deviceRecords = await tx.getRecords(devices.map(({ target }) => target))
	// a logical device is named by its IED's name then its `inst`, whatever its `ldName`
	const objectRenames = devices.flatMap(function deviceRename(
		{ from, to },
		at,
	): ObjectReferenceRename[] {
		const device = deviceRecords[at]
		if (!device) return []
		const inst =
			readAttribute({ record: device, name: DEVICE_INST_ATTRIBUTE, defaults: 'none' }) ?? ''
		return [{ from: `${from}${inst}`, to: `${to}${inst}` }]
	})
	const valueRefs = placed.flatMap((ied) =>
		ied.cloneMappings
			.filter(({ target }) => target.tagName === VALUE_TAG)
			.map(({ target }) => target),
	)
	if (valueRefs.length === 0) return
	const read = await tx.getRecords(valueRefs)
	const values = read.flatMap(function namesARenamedDevice(record): AnyRawRecord[] {
		if (!record) return []
		const value = record as AnyRawRecord
		const rewritten = rewriteObjectReference({
			value: value.value,
			renames: objectRenames,
			iedId: undefined,
		})
		return rewritten === undefined ? [] : [value]
	})
	if (values.length === 0) return
	const ancestries = await readAncestries({ records: values, query: tx })
	const candidates = values.map((value) => ({ value, ancestry: ancestries.get(value.id) ?? [] }))
	const types = await readValueTypes(tx)
	const updates = objectReferenceValueUpdates({ candidates, renames: objectRenames, types })
	for (const update of updates) {
		if (update.status !== 'updated') continue
		await tx.update(toRef(update.newRecord) as Scl.Ref<Scl.ElementsOf>, {
			value: update.newRecord.value,
		})
	}
}
