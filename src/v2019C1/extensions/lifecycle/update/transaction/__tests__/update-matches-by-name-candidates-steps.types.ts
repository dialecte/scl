import type { OfferedMapping } from './update-matches-by-name-offers-steps.types'
import type { VerbUpdateParams } from './update-matches-by-name-verbs-steps.types'

/** What a case reads of a project element before and after an update that is refused. */
export type HeldElement = {
	id: string
	tagName: string
	name: string
	templateUuid: string
	originUuid: string
}

/** Where a refusal was raised. */
export type RefusalStage = 'report' | 'apply'

/** What an update the consumer's choices make impossible said, and whether it left the project as it was. */
export type RefusedUpdate = {
	/** The watched elements of the project after the edits, before the update. */
	before: HeldElement[]
	/** What the first report, given no choice, offered. */
	offered: OfferedMapping[]
	/** Whether the first report says a decision is to be made before it is applied. */
	needsDecisions: boolean
	/** What the report given the consumer's choices offered, when it was built. */
	chosen: OfferedMapping[]
	/** The code of the refusal, when one was raised. */
	error: string | undefined
	/** Where the refusal was raised: building the report with the choices, or applying it. */
	stage: RefusalStage | undefined
	/** How many operations the apply had staged when it refused. */
	stagedWhenRefused: number | undefined
	/** The watched elements of the project once the update was refused. */
	after: HeldElement[]
}

export type RefusedUpdateParams = Omit<VerbUpdateParams, 'choose'> & {
	/** The choices the consumer gives, read from what the first report offered and what the project held. */
	choose?: VerbUpdateParams['choose']
}
