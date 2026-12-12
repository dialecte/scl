import { treeNodes } from './instance-redirects'

import { toRef } from '@dialecte/core/helpers'

import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { readAttribute } from '@/v2019C1/helpers'
import { readAncestries } from '@/v2019C1/hooks/before-commit/tuple-names'
import { objectReferenceValueUpdates, rewriteObjectReference } from '@/v2019C1/hooks/shared'

import type { FollowSourceIedNameParams } from './follow-source-ied-name.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TakeOvers } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ObjectReferenceRename } from '@/v2019C1/hooks/shared/object-reference-rewrite.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * The object reference values an IED update wrote from the source file naming one of the IED's logical devices by the
 * file's IED name (the IED's name then the device's `inst`, as `TEMPLATE` names the device in an ICD) moved to the name
 * the project gives the IED: a value the update added, one the update wrote from a text only the newer version changed, or one the consumer took over (`takeOver`), whose data attribute
 * is an `ObjRef` the system tool maintains (`objectReferenceValueUpdates`). The update renames nothing the commit sees,
 * so it names them itself; a value the project held is left as it is. Nothing is read further when both names are one.
 */
export async function followSourceIedName(
	tx: Core.Transaction<Config>,
	params: FollowSourceIedNameParams,
): Promise<void> {
	const { sourceQuery, iedRef, instanceRef, added, takeOver } = params
	const addedValues = added.filter(
		({ target }) => target.tagName === ('Val' satisfies Scl.ElementsOf),
	)
	// nothing written from the file: nothing to read
	if (addedValues.length === 0 && !takeOver && !params.writtenValueIds?.size) return
	const { name: sourceName } = await sourceQuery.getAttributes(iedRef)
	const { name } = await tx.getAttributes(instanceRef)
	if (!sourceName || !name || sourceName === name) return
	const tree = await tx.any.getTree(instanceRef)
	if (!tree) return
	const renames = deviceRenames({
		nodes: treeNodes(tree),
		from: sourceName,
		to: name,
		iedId: tree.id,
	})
	const written = new Set([
		...addedValues.map(({ target }) => target.id),
		...(params.writtenValueIds ?? []),
		...takenOverIds({ tree, takeOver }),
	])
	const values = treeNodes(tree).filter(function namesTheSourceIed(node) {
		if (node.tagName !== ('Val' satisfies Scl.ElementsOf) || !written.has(node.id)) return false
		return rewriteObjectReference({ value: node.value, renames, iedId: tree.id }) !== undefined
	}) as AnyRawRecord[]
	if (values.length === 0) return
	const ancestries = await readAncestries({ records: values, query: tx })
	const candidates = values.map((value) => ({ value, ancestry: ancestries.get(value.id) ?? [] }))
	const types = await readValueTypes(tx)
	for (const update of objectReferenceValueUpdates({ candidates, renames, types })) {
		if (update.status !== 'updated') continue
		await tx.update(toRef(update.newRecord) as Scl.Ref<Scl.ElementsOf>, {
			value: update.newRecord.value,
		})
	}
}

/** The ids of the IED's elements the consumer took the source's values over for: each named element and those below. */
function takenOverIds(params: { tree: AnyTreeRecord; takeOver: TakeOvers | undefined }): string[] {
	const { tree, takeOver } = params
	if (!takeOver) return []
	if (takeOver === 'all') return treeNodes(tree).map((node) => node.id)
	const named = new Set(takeOver.map(({ element }) => element.id))
	return treeNodes(tree)
		.filter((node) => named.has(node.id))
		.flatMap((node) => treeNodes(node).map((below) => below.id))
}

/** Each logical device of the IED, named by the file's IED name then its `inst`, renamed to the project's name. */
function deviceRenames(params: {
	nodes: readonly AnyTreeRecord[]
	from: string
	to: string
	iedId: string
}): ObjectReferenceRename[] {
	const { nodes, from, to, iedId } = params
	return nodes
		.filter((node) => node.tagName === ('LDevice' satisfies Scl.ElementsOf))
		.map(function deviceRename(device): ObjectReferenceRename {
			const inst =
				readAttribute({
					record: device,
					name: 'inst' satisfies Scl.AttributesOf<'LDevice'>,
					defaults: 'none',
				}) ?? ''
			return { from: `${from}${inst}`, to: `${to}${inst}`, withinIed: iedId }
		})
}
