import type { AnyRawRecord } from '@dialecte/core'

/** A control block sending a changed data set, with the configuration revision it goes up to. */
export type ConfRevRaise = { block: AnyRawRecord; confRev: string }

/**
 * A control block sending a data set that goes: its `datSet` removed, and the configuration revision it goes up to
 * (none when its counter cannot rise).
 */
export type DataSetRemoval = {
	block: AnyRawRecord
	confRev: string | undefined
	/** Present when the block keeps a counter that cannot rise: the value it holds and why. */
	refused?: { value: string; refusal: 'invalid' | 'overflow' }
}

/** A control block sending a changed data set whose counter cannot rise: the value it holds and why. */
export type ConfRevRefusal = {
	block: AnyRawRecord
	value: string
	refusal: 'invalid' | 'overflow'
}

/** What a change of a data set's entries does to the control blocks sending it: the counters raised, and those that cannot be. */
export type ConfRevChanges = { raises: ConfRevRaise[]; refusals: ConfRevRefusal[] }
