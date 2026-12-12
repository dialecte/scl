import type { KeptAttributeReason } from './diff.types'
import type { BoundLogicalNodeTypes } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** What the project owns on one of its elements, against a template. */
export type ProjectOwnedAttributes = {
	/** Neither compared into the decisions nor written by an update. */
	attributes: ReadonlySet<string>
	/** Among `attributes`, those whose difference the report still lists as kept, with why. */
	listedAsKept: ReadonlyMap<string, KeptAttributeReason>
}

/** What decides the attributes the project owns on one of its elements, against a template. */
export type ProjectOwnedAttributesParams = {
	tagName: string
	instanceAttributes: Readonly<Record<string, string | undefined>>
	/** The template element's attributes: a revision the template gives lower than the project's is not written. */
	sourceAttributes?: Readonly<Record<string, string | undefined>>
	/** The template element as held: whether it states an attribute, a schema default aside. */
	sourceRecord?: AnyTreeRecord
	/** Whether the template's IED lets the system tool name its logical devices (see `ValueOwnership`). */
	projectNamesLogicalDevices?: boolean
	namesFollow: NamesFollow
	/** A fork of the file itself (see `readUpdateHolds`): a bound LNode's binding follows the newer revision's. */
	bindingFollows?: boolean
	/** Whether a bound LNode takes the type the template gives it. Default: `follow`. */
	boundLogicalNodeTypes?: BoundLogicalNodeTypes
	/** The attributes the template's Services let the system tool configure on this element (`OwnershipPolicy.configurable`). */
	systemSettings?: ReadonlySet<string>
	/** The consumer takes the template's over on this element: what its settings keep is written. */
	takenOver?: boolean
	/** The project's edits of device parts the update keeps against the device file's (`notPermitted: 'decide'`). */
	notPermittedKept?: ReadonlySet<string>
	/** The attributes compared three ways (`readThreeWay`): the update lists and writes them itself, neither owned nor listed as kept here. */
	threeWayNames?: ReadonlySet<string>
}
