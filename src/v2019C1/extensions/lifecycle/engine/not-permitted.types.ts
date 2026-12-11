import type { BasePairing } from './base-pairing.types'
import type { OwnershipPolicy } from './change-ownership.types'
import type { SettableValues } from './value-ownership.types'
import type {
	Keeps,
	NotPermittedRule,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** What the consumer decided of a not-permitted edit: take the device file's value (`take`), or keep the project's. */
export type EditDecision = 'take' | 'keep'

/** The consumer's decisions on the project's elements: by record id, else the fallback (`takeOver: 'all'`, `keep: 'all'`). */
export type EditDecisions = {
	fallback?: EditDecision
	ids: ReadonlyMap<string, EditDecision>
}

/** One edit of the project of a part only the device's tool may change: the value the base held, when it held one. */
export type NotPermittedEdit = { base?: string }

/**
 * What an update given the version the device file was placed from finds the project edited of parts only the device's
 * tool may change (read once per update, see `readNotPermitted`).
 */
export type NotPermittedEdits = {
	/** What the update does with them (`Resolution.notPermitted`). */
	rule: NotPermittedRule
	/** The topmost elements the project deleted that the device owns (the newer version's record id): put back. */
	deletions: ReadonlySet<string>
	/** The attributes the project edited, by the project element's record id and the attribute's name. */
	attributes: ReadonlyMap<string, ReadonlyMap<string, NotPermittedEdit>>
	/** The `Val` texts the project edited, by the project `Val`'s record id. */
	values: ReadonlyMap<string, NotPermittedEdit>
	/** What the consumer decided (`notPermitted: 'decide'`), by project record id. */
	decisions: EditDecisions
}

export type ReadNotPermittedParams = {
	basePairing: BasePairing | undefined
	policy: OwnershipPolicy
	settableValues: SettableValues
	rule: NotPermittedRule
	namesFollow: NamesFollow
	/** Whether the project names the logical devices (`ValueOwnership.projectNamesLogicalDevices`). */
	projectNamesLogicalDevices: boolean
	takeOver: TakeOvers | undefined
	keep: Keeps | undefined
	/** The project's IED. */
	instanceTree: AnyTreeRecord
}

/** How an update treats the project's edits of one element's attributes: written as not permitted, or kept. */
export type EditedAttributes = {
	/** The edits the update overwrites (listed as changes, `notPermitted: true`). */
	listed: ReadonlyMap<string, NotPermittedEdit>
	/** The edits the update keeps against the device file's (`notPermitted: 'decide'`), by whether they wait for a decision. */
	kept: ReadonlyMap<string, NotPermittedEdit & { undecided: boolean }>
}
