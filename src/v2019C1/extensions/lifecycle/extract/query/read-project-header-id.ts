import { invariant } from '@dialecte/core/utils'

import { readAttribute } from '@/v2019C1/helpers'

import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The project's identity: the Header id of the document `query` reads. A document naming itself in no Header id (no
 * `Header`, or an empty `id`) is `ASSERTION_FAILED`, with `detail` saying what needed it.
 */
export async function readProjectHeaderId(
	query: Core.Query<Config>,
	params: { detail: string },
): Promise<string> {
	const [header] = await query.getRecordsByTagName('Header')
	const projectId = header && readAttribute({ record: header, name: 'id', defaults: 'none' })
	invariant(projectId, { key: 'ASSERTION_FAILED', detail: params.detail })
	return projectId
}
