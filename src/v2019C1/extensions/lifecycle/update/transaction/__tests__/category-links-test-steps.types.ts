import type { Config } from '@/v2019C1/config'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type * as Core from '@dialecte/core'

/** An edit a case makes to a document before the update: the project's own, or the template's newer revision. */
export type DocumentEdit = (params: {
	query: Core.Query<Config>
	tx: Core.Transaction<Config>
}) => Promise<void>

export type UpdateApplicationParams = {
	/** What is placed: an application at the project's substation (default), or a substation's cascade at a level. */
	verb?: 'asd' | 'ssd'
	/** The template: a whole document holding the application `application` the project places. */
	sourceXml: string
	/** The project the application is placed in, at its substation. */
	targetXml: string
	/** The choices of category given when the application is first placed. */
	placementMappings?: DecisionMappings
	/** The choices of category given when it is updated. */
	updateMappings?: DecisionMappings
	/** Edits the project after the placement, before the update. */
	editProject?: DocumentEdit
	/** Edits the template after the placement: the newer revision the update reads. */
	editTemplate?: DocumentEdit
	/** Stops after the placement: no update is reported or applied. */
	placeOnly?: true
	/** The reason a project left naming no category is accepted by the output checks (a fault outside the links). */
	allowDanglingLink?: string
}

/** What a placement then an update of an application from the same file reported and wrote. */
export type ApplicationUpdate = {
	/** The name of the category each link of the project names after the placement, `NOTHING` when it names none. */
	placedLinks: string[]
	/** The name of the project category the placement's report gives each category a link names. */
	placedMappedNames: string[]
	/** One `<change> <tag>` entry per decision group the update reported. */
	groups: string[]
	/** The codes of the warnings the update's report carried. */
	warnings: string[]
	/** The name of the project category the update's report gives each category a link names. */
	updateMappedNames: string[]
	/** The groups a second report of the same update lists once the first was applied. */
	secondGroups: string[]
	/** How many operations the update staged. */
	operations: number
	/** The refusal the update raised, when it did. */
	error: string | undefined
	/** The name of the category each link names after the update, `NOTHING` when it names none. */
	links: string[]
	/** The uuids a link names that no category or SubCategory of the project holds, after the update. */
	danglingLinks: string[]
	/** Whether the project's export after the update is the one it was before. */
	unchanged: boolean
}
