import { LOGICAL_NODE_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { IED_RELATIVE_REFERENCE_PREFIX } from '@/v2019C1/extensions/dataflow/constants/supervision.constants'
import { logicalNodeName } from '@/v2019C1/extensions/reference/query/build/path-extractors'
import { readAttribute } from '@/v2019C1/helpers'

import type { ElementAddress } from './object-reference-address.types'
import type { ObjectReferenceRename } from './object-reference-rewrite.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The renames from an element's names before to its names after; `shared` keeps the absolute ones to its own IED. A
 * logical device given an `ldName` is named by it from then on: the values naming it by its IED's name and its `inst`
 * take its `ldName`; one losing its `ldName` is named by its IED's name and its `inst` again.
 */
export function renamesBetween(params: {
	before: ElementAddress
	after: ElementAddress
	iedId: string
	shared: boolean
}): ObjectReferenceRename[] {
	const { before, after, iedId, shared } = params
	const absolute = shared ? { withinIed: iedId } : {}
	const renames: ObjectReferenceRename[] = [
		{
			from: before.byIed,
			to: before.byLdName ? after.byIed : (after.byLdName ?? after.byIed),
			...absolute,
		},
		...(before.byLdName
			? [{ from: before.byLdName, to: after.byLdName ?? after.byIed, ...absolute }]
			: []),
		{ from: before.relative, to: after.relative, withinIed: iedId },
	]
	return renames.filter((rename) => rename.from !== rename.to)
}

/**
 * The names an object reference value gives a logical device, a logical node or a control block: a logical device by its
 * IED's name and its `inst`, by its `ldName`, and from inside its IED (`@` and its `inst`); then `/` and a logical node's
 * prefix, class and instance; then `.` and a block's name. `undefined` for an element held by no logical device.
 */
export function addressOf(params: {
	record: AnyRawRecord
	ancestry: readonly AnyRawRecord[]
}): ElementAddress | undefined {
	const { record, ancestry } = params
	if (record.tagName === 'LDevice') {
		const inst = readText({ record, name: 'inst' })
		const ldName = readText({ record, name: 'ldName' })
		return {
			byIed: `${readName({ record: ancestry[0] })}${inst}`,
			...(ldName ? { byLdName: ldName } : {}),
			relative: `${IED_RELATIVE_REFERENCE_PREFIX}${inst}`,
		}
	}
	const parent = ancestry.at(-1)
	if (!parent || parent.tagName === 'IED') return undefined
	const above = addressOf({ record: parent, ancestry: ancestry.slice(0, -1) })
	if (!above) return undefined
	const tail = LOGICAL_NODE_TAG_SET.has(record.tagName)
		? `/${lnNameOf({ record })}`
		: `.${readName({ record })}`
	return {
		byIed: `${above.byIed}${tail}`,
		...(above.byLdName ? { byLdName: `${above.byLdName}${tail}` } : {}),
		relative: `${above.relative}${tail}`,
	}
}

function lnNameOf(params: { record: AnyRawRecord }): string {
	const { record } = params
	return logicalNodeName({
		prefix: readText({ record, name: 'prefix' }),
		lnClass: readText({ record, name: 'lnClass' }),
		inst: readText({ record, name: 'inst' }),
	})
}

function readName(params: { record: AnyRawRecord | undefined }): string {
	const { record } = params
	return record ? readText({ record, name: 'name' }) : ''
}

/** An attribute as written, `''` when absent. */
function readText(params: { record: AnyRawRecord; name: string }): string {
	return readAttribute({ record: params.record, name: params.name, defaults: 'none' }) ?? ''
}
