import type { ThreeWayView } from './three-way.types'
import type { RevisionDecision, SettableValues, TakenOver } from './value-ownership.types'
import type { AnyTreeRecord } from '@dialecte/core'

export type ReadRevisionRaisesParams = {
	/** The template's tree, as held: its values are named by its record ids. */
	sourceTree: AnyTreeRecord
	/** The instance's tree before the update is written. */
	instanceTree: AnyTreeRecord
	/** Every source element landed on an instance element (`KeyPairings.matches`): source record id → instance's. */
	matches: ReadonlyMap<string, string>
	/** The functional constraint of the template's values, by record id. */
	constraints: ReadonlyMap<string, string>
	settableValues: SettableValues
	takeOver: TakenOver
	/** The settable values compared with the version the IED was placed from: what the update writes follows it. */
	threeWay: ThreeWayView
}

/** A logical node of the template and the one of the project it landed on. */
export type PairedLogicalNode = { source: AnyTreeRecord; instance: AnyTreeRecord }

/** What the update does to the values a revision counts in one logical node. */
export type ParameterFacts = {
	/** The revisions counting a value the project keeps different from the template's. */
	kept: ReadonlySet<string>
	/** The revisions counting a value the update writes: the template's, taken over, added or not settable. */
	written: ReadonlySet<string>
}

export type RevisionDecisions = ReadonlyMap<string, RevisionDecision>
