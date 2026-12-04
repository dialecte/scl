import { isFixed } from './plan-subscription-bookkeeping'

import { OWNER_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/** The Header id of the document the query reads: the project that holds it; `undefined` when it names none. */
// dialecte-allow duplicate-read, shared-export-changed: that one refuses a Header naming no id; here none means no owner matches. Read by the subscribe verb and the commit guard of the fix IEDs alike
export async function readProjectId(query: Core.Query<Config>): Promise<string | undefined> {
	const [header] = await query.getRecordsByTagName('Header')
	return header && readAttribute({ record: header, name: 'id', defaults: 'none' })
}

/**
 * Whether the IED in the ancestry given has the engineering right `fix` and belongs to the project that holds it: its
 * `owner` names the project's Header id (`projectId`), or names none (the Header id of the file holding the IED is the
 * default). Such an IED was exported by the project; one owned by another project was imported by it.
 */
// dialecte-allow shared-export-changed: read by the subscribe verb and the commit guard of the fix IEDs alike
export function isOwnFixIed(params: {
	ancestry: readonly AnyRawRecord[]
	projectId: string | undefined
}): boolean {
	const { ancestry, projectId } = params
	if (!isFixed({ ancestry })) return false
	const ied = ancestry.find((record) => record.tagName === 'IED')
	const owner = ied && readAttribute({ record: ied, name: OWNER_ATTRIBUTE, defaults: 'none' })
	return !owner || owner === projectId
}
