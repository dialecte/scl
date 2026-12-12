import type { BasePairing } from './base-pairing.types'
import type { OwnershipPolicy } from './change-ownership.types'
import type { EditDecisions } from './not-permitted.types'
import type { SettableValues } from './value-ownership.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'

/**
 * What a value the project and the newer version may both change comes to, given what the base held:
 * - `none`: neither changed it, or both changed it the same way;
 * - `theirs`: only the newer version changed it: its value is written;
 * - `mine`: only the project changed it: its value stays;
 * - `conflict`: both changed it, differently: the consumer decides.
 */
export type ThreeWayOutcome = 'none' | 'theirs' | 'mine' | 'conflict'

/** The three values of one item: the base's, the project's and the newer version's (`undefined`: none held). */
export type ThreeWayValues = {
	base: string | undefined
	mine: string | undefined
	theirs: string | undefined
	/** The base's and the newer version's value in the project's names, when they name a renamed element: equal to either. */
	baseMapped?: string
	theirsMapped?: string
}

/** The outcome of a `Val` of a paired element, with the base's value and the project's `Val` it is about. */
export type ThreeWayItem = {
	outcome: ThreeWayOutcome
	base: string
	projectId: string
	/** The newer version's text in the project's names, when it differs from as written. */
	after?: string
}

/** The outcome of a project `Val` of a setting group the base and the newer version give one `Val` for every group. */
export type ThreeWayGroup = ThreeWayItem & { mine: string; theirs: string }

/** The outcome of an attribute of a paired element, with the value the base held, when it held one. */
export type ThreeWayAttribute = {
	outcome: ThreeWayOutcome
	base?: string
}

/** What an update does with one attribute the project and the newer version differ on, given the consumer's decisions. */
export type AttributeVerdict = {
	/** `write`: the newer version's value is written; `keep`: the project's stays, listed. */
	verdict: 'write' | 'keep'
	base?: string
	/** The reason a kept attribute is listed with. */
	reason?: 'project-change' | 'changed-on-both-sides'
	/** The consumer took the newer version's over: listed as taken over. */
	takenOver?: true
	/** A conflict nobody decided. */
	undecided?: true
}

/** What an update reads its three-way comparison of the values from, once per update. */
export type ThreeWayView = {
	/** The settable `Val`s of a pair the base holds, by the newer version's `Val` id. */
	values: ReadonlyMap<string, ThreeWayItem>
	/** The project `Val`s of a setting group compared with the value given every group, by project `Val` id. */
	groups: ReadonlyMap<string, ThreeWayGroup>
	/** The shared attributes of a pair the project and the newer version differ on, by project element id and name. */
	attributes: ReadonlyMap<string, ReadonlyMap<string, ThreeWayAttribute>>
	/** What the consumer decided (`takeOver`, `keep`), by project record id. */
	decisions: EditDecisions
	/** The project elements holding a conflict nobody decided. */
	undecided: ReadonlySet<string>
}

export type ReadThreeWayParams = {
	basePairing: BasePairing | undefined
	policy: OwnershipPolicy
	settableValues: SettableValues
	decisions: EditDecisions
	namesFollow: NamesFollow
	projectNamesLogicalDevices: boolean
}

/** What of a conflict the consumer decided, for one project element: see `threeWayDecisionOf`. */
export type ThreeWayDecisionOfParams = {
	view: ThreeWayView
	instanceId: string
}

/** The attributes of one project element and the consumer's decisions: what is asked for. */
export type AttributeVerdictsParams = {
	view: ThreeWayView
	instanceId: string
}
