import type { WriteCopyReferencesParams, WriteCopyReferencesResult } from './copy.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Write a copy's reference plan on the copy, each source element found through the clone mappings: a holder left out is
 * deleted, a reduced one gets its link removed and its expected data written. A source element with no copy (its root
 * skipped) asks nothing. Answers the source ids whose copy it removed, what that copy held included (a delete takes the
 * whole subtree) and those already gone with what held them: the copy's mappings must no longer name them.
 */
export async function writeCopyReferences(
	tx: Core.Transaction<Config>,
	params: WriteCopyReferencesParams,
): Promise<WriteCopyReferencesResult> {
	const { plan, cloneMappings } = params
	if (plan.leaveOut.size === 0 && plan.edits.length === 0) return { removed: new Set() }
	const copyOf = new Map(
		cloneMappings.map((mapping) => [mapping.source.id ?? '', mapping.target] as const),
	)
	for (const edit of plan.edits) {
		const target = copyOf.get(edit.ref.id ?? '')
		// `update` removes an attribute given `undefined`; the untyped surface takes string values only
		if (target)
			await tx.any.update(target, { attributes: edit.attributes as Record<string, string> })
	}
	// the copies to delete, read once: one already gone with what held it is not deleted again
	const leftOut = [...plan.leaveOut].flatMap((sourceId) => {
		const target = copyOf.get(sourceId)
		return target ? [{ sourceId, target }] : []
	})
	const records = (await tx.any.getRecords(leftOut.map(({ target }) => target))).filter(
		(record) => record !== undefined,
	)
	// what each deleted copy holds goes with it: read once, before the deletes
	const held = records.length ? await tx.any.findDescendantsOfEach(records) : []
	const goneTargets = new Set(
		held.flatMap((byTag) => Object.values(byTag).flatMap((group) => group.map(({ id }) => id))),
	)
	for (const record of records) await tx.any.delete(record)
	const goneBelow = cloneMappings.flatMap((mapping) =>
		goneTargets.has(mapping.target.id ?? '') ? [mapping.source.id ?? ''] : [],
	)
	return { removed: new Set([...leftOut.map(({ sourceId }) => sourceId), ...goneBelow]) }
}
