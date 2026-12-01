import type { CopySource } from './copy.types'
import type { Config } from '@/v2019C1/config'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type * as Core from '@dialecte/core'

/**
 * What a placement's source is when it is a copy (`scenario: 'copy'`): the document it writes (`same-document`) or another
 * document of the project (`other-document`). Not a copy: none — a template placed from the same document is a placement
 * from a file all the same. Read from both documents' ids (a file imported a second time is another document).
 */
export async function readCopySource(params: {
	/** The document the copy is pasted into (a query, or the transaction writing it). */
	query: Core.Query<Config>
	sourceQuery: Core.Query<Config>
	scenario: LifecycleScenario | undefined
}): Promise<CopySource | undefined> {
	if (params.scenario !== 'copy') return undefined
	const [{ id: document }, { id: source }] = await Promise.all([
		params.query.getDocumentInfo(),
		params.sourceQuery.getDocumentInfo(),
	])
	return document === source ? 'same-document' : 'other-document'
}
