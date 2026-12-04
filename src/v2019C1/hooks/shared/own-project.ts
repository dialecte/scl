import { NAME_ATTRIBUTE, OWNER_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * Whether an IED belongs to the project holding the document: its `owner` names the project's Header id
 * (`projectId`), or names none (the Header id of the file holding the IED is the default).
 */
export function isOwnProjectIed(params: {
	ied: AnyRawRecord
	projectId: string | undefined
}): boolean {
	const { ied, projectId } = params
	const owner = readAttribute({ record: ied, name: OWNER_ATTRIBUTE, defaults: 'none' })
	return !owner || owner === projectId
}

/** The names of the document's IEDs that belong to the project ({@link isOwnProjectIed}): one read of the IEDs. */
export async function readOwnProjectIedNames(
	query: Core.Query<Config>,
	params: { projectId: string | undefined },
): Promise<ReadonlySet<string>> {
	const { projectId } = params
	const ieds = await query.getRecordsByTagName(IED_TAG)
	return new Set(
		ieds.flatMap(function ownName(ied) {
			if (!isOwnProjectIed({ ied, projectId })) return []
			const name = readAttribute({ record: ied, name: NAME_ATTRIBUTE, defaults: 'none' })
			return name ? [name] : []
		}),
	)
}
