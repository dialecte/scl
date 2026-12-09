import { COPY_FILE_TYPES } from './copy-ied.constants'

import { readDocumentFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'
import { readAttribute } from '@/v2019C1/helpers'

import type { Config } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

/**
 * The type of file a document is: the one its Header declares (`fileType`) when it names one, else the one its extension
 * names. A document is what its own Header says it is, whatever name it was saved under.
 */
export async function readCopyFileType(
	query: Core.Query<Config>,
): Promise<SclFileType | undefined> {
	const [header] = await query.getRecordsByTagName('Header')
	const declared = header && readAttribute({ record: header, name: 'fileType', defaults: 'none' })
	if (declared && COPY_FILE_TYPES.has(declared)) return declared as SclFileType
	return readDocumentFileType(query)
}
