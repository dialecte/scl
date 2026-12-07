import type { DATAFLOW_IED_REASON, FIXED_IED_REASON } from './fixed-ied-writes.constants'
import type { Scl } from '@/v2019C1/config'

/** Why the engine leaves a record as it is: it sits in an IED with the `fix` engineering right. */
export type FixedIedReason = typeof FIXED_IED_REASON

/**
 * Why the engine leaves a record as it is: it sits in an IED with the `fix` engineering right, or in one received
 * with the `dataflow` right where its write is none of the importing project's dataflow actions.
 */
export type GuardedIedReason = FixedIedReason | typeof DATAFLOW_IED_REASON

/** An IED with the `fix` engineering right: never written. */
export type FixedIed = { tagName: 'IED'; id: string; name: string | undefined }

/** The IEDs of the document with the `fix` engineering right, by record id: read once per cascade. */
export type FixedIeds = ReadonlyMap<string, FixedIed>

/** A write the engine leaves out because its record sits in a fix IED: the IED, the record and what it would do. */
export type FixedIedWrite = {
	ied: FixedIed
	record: { tagName: string; id: string }
	status: Scl.Operation['status']
}

/** The writes kept, and those left out because they fall inside a fix IED. */
export type SplitFixedIedWrites = {
	operations: Scl.Operation[]
	kept: FixedIedWrite[]
}

/** The IEDs a commit guards: those with the `fix` right, and those received from another project with `dataflow`. */
export type GuardedIedRights = { fix: FixedIeds; dataflow: FixedIeds }

/**
 * The IEDs holding the `fix` or `dataflow` right as one lookup reads them: those a commit guards, and among them those
 * received from another project (`owner` naming another project's Header id), whatever their right.
 */
export type IedRightsRead = GuardedIedRights & { received: FixedIeds }
