// The clean-up extension's types a consumer names: the preview of what a commit removes and refuses, and one constant,
// the key a prepare's reports hold that preview under. The runtime extension object (registered via
// `createSclProject`) is not re-exported here.

export { COMMIT_PRUNE_REPORT } from '@/v2019C1/hooks/before-commit/commit-prune-report.constants'

export type {
	CommitPrune,
	CommitPruneOptions,
	CommitPrunedContainer,
	CommitPrunedElement,
	CommitPrunedIdentity,
	CommitPrunedType,
} from './transaction/commit-prune.types'
export type {
	CommitRefusal,
	CommitRefusalElement,
} from '@/v2019C1/hooks/before-commit/commit-plan.types'
export type { OutOfScopeVariable } from './query/out-of-scope-variables.types'
export type { RepairedVariables } from './transaction/repair-out-of-scope-variables.types'
export type { NormalisedReferenceGroups } from '@/v2019C1/hooks/shared/stray-lnode-uuid.types'
