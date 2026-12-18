import type { DocumentEdit } from './category-links-test-steps.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'

export type OfferParams = {
	/** The template: a whole document holding the application `application`. */
	sourceXml: string
	/** The project the application is placed in, at its substation. */
	targetXml: string
	/** Edits the project after the placement. */
	editProject?: DocumentEdit
	/** Edits the template after the placement: the newer revision. */
	editTemplate?: DocumentEdit
	/** The choices the consumer gives, read from what the first report offered (default: none). */
	choose?: (offered: OfferedMapping[]) => DecisionMappings
}

/** One match choice of a report, as a case reads it. */
export type OfferedMapping = {
	id: string
	sourceId: string | undefined
	placedForId: string | undefined
	tagName: string
	kind: string
	reason: string
	ambiguous: boolean
	locked: boolean
	canCreate: boolean | undefined
	/** The record ids of the project elements offered. */
	candidateIds: string[]
	/** Where it lands: the project element chosen, a new element, or nothing decided. */
	landing: 'existing' | 'create' | 'none'
	/** The record id of the project element it lands on, when it does. */
	existingId: string | undefined
}

/** A role of the project's placed application, as a case reads it. */
export type RoleRead = {
	id: string
	name: string
	templateUuid: string
	originUuid: string
	/** How many contents the role holds. */
	contents: number
}

/** What the reports of an update with match choices said and what applying wrote. */
export type MatchUpdate = {
	/** The roles of the placed application after the edits, before the update. */
	rolesBefore: RoleRead[]
	/** What the first report, given no choice, offered. */
	offered: OfferedMapping[]
	/** The groups of that report, `<change> <tag>`, sorted. */
	offeredGroups: string[]
	/** What the report given the consumer's choices offered. */
	chosen: OfferedMapping[]
	/** The groups of that report. */
	chosenGroups: string[]
	/** How many operations applying it staged. */
	operations: number
	/** The roles of the placed application after the apply. */
	rolesAfter: RoleRead[]
	/** What a report offers once applied, given the choices the consumer makes from its own offers. */
	againOffered: OfferedMapping[]
	/** The groups of that report. */
	againGroups: string[]
	/** How many operations applying that second report staged. */
	againOperations: number
	/** What a report given no choice offers once applied. */
	freshOffered: OfferedMapping[]
	/** The refusal the reports or the apply raised, when one did. */
	error: string | undefined
}
