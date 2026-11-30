import type { FixedIedReason } from './fixed-ied-writes.types'

/** Why the engine leaves a record as it is: it sits in an IED with the `fix` engineering right. */
export const FIXED_IED_REASON: FixedIedReason = 'eng-right-fix'
