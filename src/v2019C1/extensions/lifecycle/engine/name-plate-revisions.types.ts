import type { SettableValues } from './value-ownership.types'
import type { AnyTreeRecord } from '@dialecte/core'

export type RaiseNamePlateRevisionsParams = {
	/** The template's tree, as held: its settable values are named by its record ids. */
	sourceTree: AnyTreeRecord
	/** The instance's tree, read again once the update is written. */
	instanceTree: AnyTreeRecord
	/** Every source element landed on an instance element (`KeyPairings.matches`): source record id → instance's. */
	matches: ReadonlyMap<string, string>
	settableValues: SettableValues
}

/** A logical node of the template and the one of the project it landed on. */
export type PairedLogicalNode = { source: AnyTreeRecord; instance: AnyTreeRecord }

/** A name plate revision to raise: the project's logical node, the template's, the revision. */
export type RevisionRaise = PairedLogicalNode & { revision: string }
