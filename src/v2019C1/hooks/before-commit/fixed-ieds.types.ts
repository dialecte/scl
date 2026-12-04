import type { CommitStepName } from './commit-plan.types'
import type { Scl } from '@/v2019C1/config'
import type {
	FixedIed,
	FixedIedWrite,
	GuardedIedRights,
} from '@/v2019C1/hooks/shared/fixed-ied-writes.types'

/**
 * A write left out of the commit because it falls inside an IED with the `fix` engineering right (or received with
 * `dataflow` and none of the project's dataflow actions), with what would have
 * written it: a step of the commit, `renames` for the references a rename's hook left as they are, or
 * `minRequestedScdFiles` for the stamp of the current SCD an edit's hook left out (one per IED).
 */
export type FixedKeptWrite = FixedIedWrite & {
	step: CommitStepName | 'renames' | 'minRequestedScdFiles'
}

/** The IEDs a commit guards ({@link GuardedIedRights}), as judged before and after the transaction. */
export type GuardedIeds = GuardedIedRights

/** The writes of a commit, the transaction's first, then each step's, and the guarded IED each record sits in, by id. */
export type WrittenInGuarded = {
	written: { operation: Scl.Operation; step: CommitStepName | undefined }[]
	iedOf: ReadonlyMap<string, FixedIed>
}
