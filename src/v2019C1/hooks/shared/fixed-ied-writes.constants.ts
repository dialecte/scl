import type { FixedIedReason, FixedIeds } from './fixed-ied-writes.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** Why the engine leaves a record as it is: it sits in an IED with the `fix` engineering right. */
export const FIXED_IED_REASON: FixedIedReason = 'eng-right-fix'

/** The fix IEDs each transaction read, by the transaction reading them: a cascade reads them once per transaction. */
export const FIXED_IEDS_BY_READER = new WeakMap<Core.Query<Config>, Promise<FixedIeds>>()
