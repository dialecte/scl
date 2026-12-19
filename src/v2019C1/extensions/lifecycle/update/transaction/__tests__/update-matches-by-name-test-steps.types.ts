import type { DocumentEdit } from './category-links-test-steps.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'

export type UpdateParams = {
	/** What is placed and updated: an application at the project's substation (default), or a substation's content at a level. */
	verb?: 'asd' | 'ssd'
	/** The template: a whole document holding the application `application`. */
	sourceXml: string
	/** The project the application is placed in, at its substation. */
	targetXml: string
	/** How the application comes into the project, and how the second report reads it: an update, or a fork. */
	scenario?: 'template' | 'fork'
	/** Edits the project after the placement, before the second report. */
	editProject?: DocumentEdit
	/** Edits the template after the placement: the newer revision the second report reads. */
	editTemplate?: DocumentEdit
	/** The choices of the consumer when the template is first placed. */
	placementMappings?: DecisionMappings
	/** The choices of the consumer on the second report. */
	mappings?: DecisionMappings
	/** The decision given to each group of the second report, by group id. */
	decide?: (report: DiffReport) => DecisionMap
}

/** One mapping of a report, as a case reads it. */
export type ReadMapping = {
	tagName: string
	kind: string
	reason: string
}

/** What the second report of a template or fork said, and what applying it wrote. */
export type UpdateRead = {
	/** One `<change> <tag>` entry per decision group of the report, sorted. */
	groups: string[]
	/** Every mapping the report lists, those of its instances included. */
	mappings: ReadMapping[]
	/** The groups a third report lists once the second was applied, sorted. */
	secondGroups: string[]
	/** How many operations applying the second report staged. */
	operations: number
	/** The refusal the report or the apply raised, when it did. */
	error: string | undefined
	/** The name of every role of the project's application HMI, in the document order, after the apply. */
	roleNames: string[]
}
