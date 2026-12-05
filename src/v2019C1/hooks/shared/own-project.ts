import { OWNER_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { readAttribute } from '@/v2019C1/helpers'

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
