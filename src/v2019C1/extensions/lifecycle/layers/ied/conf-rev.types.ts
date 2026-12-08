import type { DataType } from '@dialecte/core'

/** A next revision, or why there is none: see `raiseRevision`. */
export type NextConfRev = { next: string } | { refusal: 'invalid' | 'overflow' }

/** An affected control's counter in an extraction: raised, none to raise (it states no counter), or left with why. */
export type ExtractionConfRev =
	| { confRev: string }
	| { absent: true }
	| { notRaised: { value: string; refusal: 'invalid' | 'overflow' } }

/** What `raiseRevision` raises: the value as written, the step it grows by and the type it must still hold. */
export type RaiseRevisionParams = { value: string | undefined; step: number; type: DataType }
