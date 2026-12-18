import type { StayingFunction } from './move.types'
import type { Scl } from '@/v2019C1/config'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'

export type ResolveApplicationMoveParams = {
	/** The element moved: an Application composes Functions, any other element has no follower. */
	ref: Scl.Ref<Scl.ElementsOf>
	/** The parent the element is moved under. */
	parent: Scl.Ref<Scl.ElementsOf>
	/** The consumer's choices of the levels the Functions land on, as a copy takes them. */
	decisionMappings?: DecisionMappings
}

/** A Function that moves with the Application, and the parent it lands under. */
export type FollowerMove = {
	ref: Scl.Ref<'Function'>
	parent: Scl.Ref<Scl.ElementsOf>
}

/** What moves with an element and what stays, read before anything is staged. */
export type ApplicationMovePlan = {
	followers: FollowerMove[]
	staying: StayingFunction[]
}
