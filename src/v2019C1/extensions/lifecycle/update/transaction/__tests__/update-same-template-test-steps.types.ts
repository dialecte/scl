import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** An edit a case makes to a document before the update: the project's own, or the template's newer revision. */
export type DocumentEdit = (params: {
	query: Core.Query<Config>
	tx: Core.Transaction<Config>
}) => Promise<void>

/** What is placed and where: a function or an application in the project's bay, or the IED of the template file. */
export type TemplateUnit =
	| {
			verb: 'fsd'
			/** The record id of the template's function. */
			unitId: string
			/** The project's bay the function is placed in. */
			anchorId: string
	  }
	| {
			verb: 'asd'
			/** The record id of the template's application. */
			unitId: string
			/** The project's substation the application is placed in. */
			anchorId: string
	  }
	| { verb: 'ied' }

export type UpdateFromSameFileParams = {
	unit: TemplateUnit
	sourceXml: string
	targetXml: string
	/** Edits the project after the first placement, before the update. */
	editProject?: DocumentEdit
	/** Edits the template after the first placement: the newer revision the update reads. */
	editTemplate?: DocumentEdit
	/** Applies the update with every group accepted, instead of the default decisions. */
	acceptEvery?: boolean
}

/** What a placement then an update from the same file reported and wrote. */
export type SameFileUpdate = {
	/** One `<change> <tag>` entry per decision group the update reported. */
	groups: string[]
	/** The codes of the warnings the report carried. */
	warnings: string[]
	/** How many operations the apply staged. */
	operations: number
	/** The refusal the apply raised, when it did. */
	error: string | undefined
	/** The project's export after the placement and any edit, before the update was applied. */
	before: string
	/** The project's export after the update was applied. */
	after: string
}
