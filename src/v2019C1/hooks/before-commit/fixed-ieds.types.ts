import type { CommitStepName } from './commit-plan.types'
import type { FixedIedWrite } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'

/**
 * A write left out of the commit because it falls inside an IED with the `fix` engineering right, with what would have
 * written it: a step of the commit, `renames` for the references a rename's hook left as they are, or
 * `minRequestedScdFiles` for the stamp of the current SCD an edit's hook left out (one per IED).
 */
export type FixedKeptWrite = FixedIedWrite & {
	step: CommitStepName | 'renames' | 'minRequestedScdFiles'
}
