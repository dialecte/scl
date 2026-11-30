import {
	DATA_ATTRIBUTE_INSTANCE_TAG,
	OBJECT_REFERENCE_BASIC_TYPE,
	OBJECT_REFERENCE_BOUNDARIES,
} from './object-reference-rewrite.constants'

import { LOGICAL_NODE_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute, readValueImport } from '@/v2019C1/helpers'

import type {
	MemberWalk,
	ObjectReferenceCandidate,
	ObjectReferenceRename,
} from './object-reference-rewrite.types'
import type { Scl } from '@/v2019C1/config'
import type {
	TypeMember,
	ValueTypes,
} from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * An object reference value written with the names it follows to: of the renames applying in the IED holding it (`iedId`:
 * those with no `withinIed`, and those within that IED), the longest `from` it starts with, followed by nothing, a `/` or
 * a `.`, replaced by its `to` (of two of one length, the one within that IED), the rest kept (`P1LD0/Q0XCBR1.Pos.stVal` -> `P9LD0/Q0XCBR1.Pos.stVal`). `undefined` when no
 * rename names it: a value by uuid (`#UID...`) never does. Each value is rewritten once, from the names before every
 * rename, so two renames swapping names are followed both ways.
 *
 * @intent rewrite an ObjectReference value after a rename, follow IED / logical device / logical node / control block names in an object reference
 */
export function rewriteObjectReference(params: {
	value: string
	renames: readonly ObjectReferenceRename[]
	iedId: string | undefined
}): string | undefined {
	const { renames, iedId } = params
	const value = params.value.trim()
	const matching = renames.filter(function startsTheValue({ from, withinIed }) {
		if (withinIed !== undefined && withinIed !== iedId) return false
		return value.startsWith(from) && OBJECT_REFERENCE_BOUNDARIES.has(value.charAt(from.length))
	})
	if (matching.length === 0) return undefined
	// the longest name wins; of two of one length, the one within the value's own IED (its own device, not another's)
	const longest = matching.reduce((kept, rename) =>
		rename.from.length > kept.from.length ||
		(rename.from.length === kept.from.length &&
			rename.withinIed !== undefined &&
			kept.withinIed === undefined)
			? rename
			: kept,
	)
	const rewritten = longest.to + value.slice(longest.from.length)
	return rewritten === value ? undefined : rewritten
}

/**
 * The updates of the values a set of renames moves, among `candidates` (each `Val` with the records above it, from its
 * IED down): a value of a data attribute instance of an IED whose data attribute is of the basic type `ObjRef` and whose
 * effective `valImport` is true (`readValueImport`), the system tool maintaining it then. A value of the template's types,
 * of a specification or of another basic type, a value not imported, is left as it is whatever its text. Reads nothing:
 * the caller gives the template's types (`readValueTypes`).
 *
 * The commit's own step calls it for the renames of a transaction; it is exported for a caller naming the elements it
 * clones itself (a names-only pass over a set of cloned IEDs, a copy), whose clones are created under their final names
 * and are no rename the commit sees: that caller gives its own renames (from each clone's source names) and values.
 *
 * @intent update the ObjectReference values naming renamed IEDs, logical devices, logical nodes or control blocks, over a set of values held in memory
 */
export function objectReferenceValueUpdates(params: {
	candidates: readonly ObjectReferenceCandidate[]
	renames: readonly ObjectReferenceRename[]
	types: ValueTypes
}): Scl.Operation[] {
	const { candidates, renames, types } = params
	return candidates.flatMap(function valueUpdate({ value, ancestry }) {
		const [ied] = ancestry
		const instance = ancestry.at(-1)
		if (ied?.tagName !== 'IED' || instance?.tagName !== DATA_ATTRIBUTE_INSTANCE_TAG) return []
		const rewritten = rewriteObjectReference({ value: value.value, renames, iedId: ied.id })
		if (rewritten === undefined) return []
		const dataAttribute = dataAttributeOf({ ancestry, types })
		if (dataAttribute?.definition.bType !== OBJECT_REFERENCE_BASIC_TYPE) return []
		if (!readValueImport({ instance, dataAttribute: dataAttribute.record })) return []
		return [
			{
				status: 'updated',
				oldRecord: value as Scl.RawRecord<Scl.ElementsOf>,
				newRecord: { ...value, value: rewritten } as Scl.RawRecord<Scl.ElementsOf>,
			},
		]
	})
}

/**
 * The data attribute a data attribute instance gives its value for: from the type of its logical node, the member each
 * data instance below it names (`DOI`, `SDI`, `DAI`); `undefined` when a type or a member is not found.
 */
function dataAttributeOf(params: {
	ancestry: readonly AnyRawRecord[]
	types: ValueTypes
}): TypeMember | undefined {
	const { ancestry, types } = params
	const logicalNodeAt = ancestry.findIndex((record) => LOGICAL_NODE_TAG_SET.has(record.tagName))
	if (logicalNodeAt < 0) return undefined
	const lnType = readAttribute({
		record: ancestry[logicalNodeAt],
		name: 'lnType',
		defaults: 'none',
	})
	const start: MemberWalk = { typeId: lnType || undefined }
	const found = ancestry.slice(logicalNodeAt + 1).reduce(function memberOf(walked, instance) {
		const name = readAttribute({ record: instance, name: 'name', defaults: 'none' }) ?? ''
		const member = walked.typeId ? types.membersById.get(walked.typeId)?.get(name) : undefined
		return { typeId: member?.type, member }
	}, start)
	return found.member
}
