// The preview's types live beside the commit that reports them (hooks/before-commit/commit-prune-report.types.ts).
export type {
	CommitPrune,
	CommitPrunedContainer,
	CommitPrunedElement,
	CommitPrunedIdentity,
	CommitPrunedType,
} from '@/v2019C1/hooks/before-commit/commit-prune-report.types'

/** How the preview reads a transaction the commit refuses. */
export type CommitPruneOptions = {
	/**
	 * List the moves the commit does not follow, the incoherent uuid references and the writes inside a fix IED in
	 * `refusals` instead of throwing the first; every other refusal still throws.
	 */
	collect?: boolean
}
