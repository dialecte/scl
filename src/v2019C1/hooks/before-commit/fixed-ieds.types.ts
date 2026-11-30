import type { CommitStepName } from './commit-plan.types'
import type { FixedIedWrite } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'

/**
 * A write left out of the commit because it falls inside an IED with the `fix` engineering right, with what would have
 * written it: a step of the commit, or `renames` for the references a rename's hook left as they are.
 */
export type FixedKeptWrite = FixedIedWrite & { step: CommitStepName | 'renames' }
