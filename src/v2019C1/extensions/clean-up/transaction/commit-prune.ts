import { planCommit } from '@/v2019C1/hooks/before-commit/before-commit'
import { describeCommitPrune } from '@/v2019C1/hooks/before-commit/commit-prune-report'

import type { CommitPrune, CommitPruneOptions } from './commit-prune.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * What the commit of this transaction will prune, before it does, without writing: the commit's own steps run over the
 * operations staged so far. Each container comes in document order with its identity, its parent, the element a
 * reference path names at or above it (`owner`), why it goes, every record it holds (another tool's data included) and
 * what goes with it outside (a data set's control blocks, the references naming it, `cleared` and `revised`); then the
 * types the commit removes as unused with their records, what the commit's moves remove with why each goes, and the
 * LNodes it releases with the binding each had and is left with. Together they name every record the commit removes
 * beyond the transaction's own edits, each once.
 *
 * A preview holds only for the staged state it read (`stagedCount` operations): call it last, after every write, then
 * commit or discard. A step the commit gains later is seen here without a change. A transaction the commit refuses
 * throws the same error; with `{ collect: true }`, every move the commit does not follow (`MOVE_NOT_FOLLOWED`) and every
 * incoherent uuid reference (`REFERENCE_INCOHERENT`) is listed in `refusals` instead, in the order the commit judges
 * them (the commit refuses with the first), and the rest of the preview reads the commit as if they were accepted; every
 * other refusal still throws. The ids of records the commit creates (a `Private` wrapping an element of the extension
 * namespace, on a move or a create) are not part of the preview; the ids of the containers it prunes are stable.
 *
 * Read last before a commit, the same preview comes from the prepare itself, with no second run of the commit's steps:
 * `prepare(write, { reports: true })`, then `readHookReport({ reports: prepared.reports, key: COMMIT_PRUNE_REPORT })`.
 *
 * @intent preview what the commit will remove, warn before a commit prunes a container, list what a commit deletes beyond the edits
 */
export async function commitPrune(
	tx: Core.Transaction<Config>,
	options: CommitPruneOptions = {},
): Promise<CommitPrune> {
	const operations = tx.getStagedOperations()
	const planned = await planCommit({ operations, query: tx, collect: options.collect ?? false })
	return describeCommitPrune({ query: tx, operations, planned })
}
