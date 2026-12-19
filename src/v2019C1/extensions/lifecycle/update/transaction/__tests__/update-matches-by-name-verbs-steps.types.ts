import type { DocumentEdit } from './category-links-test-steps.types'
import type { OfferedMapping } from './update-matches-by-name-offers-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'

/** What a case places and updates: an application at a substation, a function template in a bay, or a substation at a level. */
export type VerbName = 'asd' | 'fsd' | 'ssd'

export type VerbUpdateParams = {
	verb: VerbName
	/** The template: a whole document. */
	sourceXml: string
	/** The project the template is placed in. */
	targetXml: string
	/** Edits the project after the placement. */
	editProject?: DocumentEdit
	/** Edits the template after the placement: the newer revision. */
	editTemplate?: DocumentEdit
	/** The tags whose elements the case reads before and after the update. */
	watch: readonly Scl.ElementsOf[]
	/** The choices the consumer gives, read from what the first report offered and what the project held (default: none). */
	choose?: (params: { offered: OfferedMapping[]; before: ElementRead[] }) => DecisionMappings
}

/** One element of the project, as a case reads it. */
export type ElementRead = {
	id: string
	tagName: string
	name: string
	templateUuid: string
	originUuid: string
	/** The uuid a link of a category names, when the element is one. */
	linkedUuid: string
	/** The elements above it, the nearest first. */
	ancestors: { tagName: string; id: string; name: string }[]
}

/** A warning of a report, as a case reads it. */
export type WarningRead = {
	code: string
	/** The id of the project element the warning is about. */
	referenceId: string | undefined
	/** The key an element was paired on, when the warning says it. */
	key: string | undefined
}

/** What the reports of an update said and what applying it wrote. */
export type VerbUpdate = {
	/** The watched elements of the project after the edits, before the update. */
	before: ElementRead[]
	/** What the first report, given no choice, offered. */
	offered: OfferedMapping[]
	/** The groups of that report, `<change> <tag>`, sorted. */
	offeredGroups: string[]
	/** The warnings of that report. */
	offeredWarnings: WarningRead[]
	/** What the report given the consumer's choices offered. */
	chosen: OfferedMapping[]
	/** The groups of that report. */
	chosenGroups: string[]
	/** How many operations applying it staged. */
	operations: number
	/** The watched elements of the project after the apply. */
	after: ElementRead[]
	/** The groups a report lists once the update is applied. */
	againGroups: string[]
	/** What a report given no choice offers once applied. */
	againOffered: OfferedMapping[]
	/** The refusal the reports or the apply raised, when one did. */
	error: string | undefined
}
