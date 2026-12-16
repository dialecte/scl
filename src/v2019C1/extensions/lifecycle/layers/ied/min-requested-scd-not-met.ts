import { projectFileUuidReader } from '@/v2019C1/extensions/lifecycle/engine/project-file-entries'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	EntryOfParams,
	MinRequestedScdNotMet,
	ReadMinRequestedScdNotMetParams,
	ScdFileRevision,
} from './min-requested-scd-not-met.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The warning of an update from an IID whose IED does not name the project's file as the IED of the project does: the
 * IED's own `MinRequestedSCDFile` entry for the project's file (`fileUuid` the project's Header uuid; the hooks keep it
 * at the Header's version and revision of the IED's last configuration edit) against the IID's IED's entry for that
 * file, at another version or revision (`named`), or none. Equality only, never ordered. `undefined` when they are
 * equal, when the IED of the project holds no entry for the project's file, or when the project's Header gives no
 * uuid. One read of the project's Header (the caller's reader when given, read once for the report), one of each IED's
 * entries, the IID's read only when the project's IED holds one. The hooks' `planMinRequestedScdFiles` writes the entries; this only compares them, between two documents.
 */
export async function readMinRequestedScdNotMet(
	query: Core.Query<Config>,
	params: ReadMinRequestedScdNotMetParams,
): Promise<MinRequestedScdNotMet | undefined> {
	const { sourceQuery, sourceIed, instance } = params
	const projectFileUuid = params.projectFileUuid ?? projectFileUuidReader(query)
	const fileUuid = await projectFileUuid()
	if (!fileUuid) return undefined
	const required = await entryOf({ query, ied: instance, fileUuid })
	if (!required) return undefined
	const named = await entryOf({ query: sourceQuery, ied: sourceIed, fileUuid })
	if (named?.version === required.version && named.revision === required.revision) return undefined
	return {
		code: 'min-requested-scd-not-met',
		instance,
		required: { fileUuid, ...required },
		...(named ? { named } : {}),
	}
}

/** The version and revision an IED's first `MinRequestedSCDFile` entry for the file names it at. One read. */
async function entryOf(params: EntryOfParams): Promise<ScdFileRevision | undefined> {
	const { query, ied, fileUuid } = params
	const { MinRequestedSCDFile: entries = [] } = await query.findDescendants(ied, {
		collect: ['MinRequestedSCDFile'],
	})
	const entry = entries
		.map((record) => readAttributes({ record, defaults: 'none' }))
		.find((attributes) => attributes.fileUuid === fileUuid)
	return entry ? { version: entry.version ?? '', revision: entry.revision ?? '' } : undefined
}
