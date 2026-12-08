import { toRef } from '@dialecte/core/helpers'

import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { VALUE_TAG } from '@/v2019C1/hooks/before-commit/object-reference-values.constants'
import { readAncestries } from '@/v2019C1/hooks/before-commit/tuple-names'
import { objectReferenceValueUpdates } from '@/v2019C1/hooks/shared'

import type { FollowCopiedObjectReferencesParams } from './apply-ied-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ObjectReferenceRename } from '@/v2019C1/hooks/shared/object-reference-rewrite.types'
import type * as Core from '@dialecte/core'

/**
 * The object reference values of the copy naming one of its logical devices by the `ldName` the copy renewed follow the new
 * name, in the copy only: the original keeps naming its own (those naming a device by the IED's name are followed with the
 * other names of the carried IED). A value follows only when the definition types it as an object reference the file may
 * set (see `objectReferenceValueUpdates`). The values are read once; nothing is read when no `ldName` changed.
 */
export async function followCopiedObjectReferences(
	tx: Core.Transaction<Config>,
	params: FollowCopiedObjectReferencesParams,
): Promise<void> {
	const { renewals, placed } = params
	const values = placed.cloneMappings
		.filter(({ target }) => target.tagName === VALUE_TAG)
		.map(({ target }) => target)
	const renames = renewals
		.filter(({ attribute }) => attribute === 'ldName')
		.map(({ value, renewed }): ObjectReferenceRename => ({ from: value, to: renewed }))
	if (renames.length === 0 || values.length === 0) return
	const records = (await tx.getRecords(values)).flatMap((record) => (record ? [record] : []))
	const ancestries = await readAncestries({ records, query: tx })
	const candidates = records.map((value) => ({ value, ancestry: ancestries.get(value.id) ?? [] }))
	const types = await readValueTypes(tx)
	const updates = objectReferenceValueUpdates({ candidates, renames, types })
	for (const update of updates) {
		if (update.status !== 'updated') continue
		await tx.update(toRef(update.newRecord) as Scl.Ref<Scl.ElementsOf>, {
			value: update.newRecord.value,
		})
	}
}
