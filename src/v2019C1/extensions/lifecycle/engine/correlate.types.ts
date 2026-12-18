import type { AnyRefOrRecord } from '@dialecte/core'

/** A source record id → the element it became in the applied document. */
export type AppliedTargets = ReadonlyMap<string, AnyRefOrRecord>
