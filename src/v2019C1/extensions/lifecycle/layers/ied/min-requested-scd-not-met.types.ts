import type { Config, Scl } from '@/v2019C1/config'
import type { ProjectFileUuid } from '@/v2019C1/extensions/lifecycle/engine/project-file-entries.types'
import type * as Core from '@dialecte/core'

/** A version and revision of a project file, as an IED's `MinRequestedSCDFile` entry names it. */
export type ScdFileRevision = { version: string; revision: string }

/**
 * An update from an IID whose IED names the project's file at another version or revision than the IED of the project
 * does, or does not name it: the IID was exported before the IED's last edit in this project, or from another project.
 * Information: the update is listed and decided as any.
 */
export type MinRequestedScdNotMet = {
	code: 'min-requested-scd-not-met'
	/** The IED of the project the update changes. */
	instance: Scl.Ref<'IED'>
	/** The IED's own entry for the project's file: the file (the project's Header uuid), its version and revision. */
	required: ScdFileRevision & { fileUuid: string }
	/** The version and revision the IID's IED names that file at; absent when it does not name it. */
	named?: ScdFileRevision
}

export type ReadMinRequestedScdNotMetParams = {
	/** The IID. */
	sourceQuery: Core.Query<Config>
	/** The IID's IED, as read once by the caller. */
	sourceIed: Scl.Ref<'IED'>
	/** The IED of the project the update changes. */
	instance: Scl.Ref<'IED'>
	/** The project's Header uuid, read once by the caller for the report (default: read here). */
	projectFileUuid?: ProjectFileUuid
}

export type EntryOfParams = {
	query: Core.Query<Config>
	ied: Scl.Ref<'IED'>
	/** The project's Header uuid. */
	fileUuid: string
}
