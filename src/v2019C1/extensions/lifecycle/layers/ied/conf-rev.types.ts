import type { DataType } from '@dialecte/core'

/** Why a revision is not raised: `invalid` (no integer of its type) or `overflow` (the step takes it past its bound). */
export type RevisionRefusal = 'invalid' | 'overflow'

/** A next revision, or why there is none; see `raiseRevision`. */
export type NextConfRev = { next: string } | { refusal: RevisionRefusal }

/**
 * What a control block states as its `confRev`, once the definition is applied: the value, none to raise (`absent`:
 * stated none where the definition makes it optional), or refused (`invalid`: stated none where it is required).
 */
export type StatedConfRev = { value: string } | { absent: true } | { refusal: 'invalid' }

/** The next `confRev` of a control block: its raise, or `absent` when it has none to raise. */
export type ConfRevRaise = NextConfRev | { absent: true }

/** An affected control's counter in an extraction: raised, none to raise (it states no counter), or left with why. */
export type ExtractionConfRev =
	| { confRev: string }
	| { absent: true }
	| { notRaised: { value: string; refusal: RevisionRefusal } }

/** What `raiseRevision` raises: the value as written (none: not stated), the step it grows by and the type it must still hold. */
export type RaiseRevisionParams = {
	value: string | undefined
	step: number
	type: DataType
}
