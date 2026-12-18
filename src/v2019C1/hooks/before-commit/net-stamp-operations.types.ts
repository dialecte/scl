import type { Scl } from '@/v2019C1/config'

/** What {@link netStampOperations} nets: the operations of the commit, in order. */
export type NetParams = { operations: ReadonlyArray<Scl.Operation> }

/** The two ends of a record across a commit: its first old state and its last new state; none when created or deleted. */
export type NetEnds = {
	before: Scl.RawRecord<Scl.ElementsOf> | undefined
	after: Scl.RawRecord<Scl.ElementsOf> | undefined
}
