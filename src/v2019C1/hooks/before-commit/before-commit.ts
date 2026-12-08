import { NO_WRITES } from './before-commit.constants'
import { reportCommitPrune } from './commit-prune-report'
import { COMMIT_STEPS } from './commit-steps.constants'

import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'

import type {
	CommitPlan,
	CommitRefusal,
	CommitState,
	CommitStepName,
	PlannedCommit,
	StepWrites,
} from './commit-plan.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Once the transaction's work is done, what the commit stages beyond it: the steps of {@link COMMIT_STEPS} run in order
 * by {@link planCommit} - a moved subtree holding what a move does not follow refused first, the LNodes' namings, the
 * names and agreement of the references, what the transaction's moves change around them (paths, references out of
 * reach, terminals across substations, wrappers), the LNodes of a deleted logical node released, the unused types and
 * the containers left holding nothing pruned - whatever wrote: a delete, an apply, an extract, a move. A record deleted
 * with a child left in the store refuses the commit. Last, an IED with the `fix` engineering right is guarded: a write
 * of the transaction inside one refuses the commit (`IED_FIXED_WRITTEN`), a write a step staged there is taken back.
 *
 * Asked for reports (`prepare(write, { reports: true })`), it hands back what the commit prunes under
 * `COMMIT_PRUNE_REPORT`, the preview `tx.cleanUp.commitPrune()` reads, from this one run of the steps.
 */
export async function beforeCommit(params: {
	operations: ReadonlyArray<Scl.Operation>
	query: Core.Query<Config>
	reportToCaller?: Core.ReportToCaller
}): Promise<Scl.Operation[]> {
	const { operations, query, reportToCaller } = params
	const planned = await planCommit({ operations, query })
	// described while the containers it prunes are still there: core stages what the plan returns after this hook
	if (reportToCaller) await reportCommitPrune({ query, operations, planned, reportToCaller })
	return planned.staged
}

// dialecte-allow shared-export-changed: its plan gains `paramRevsNotRaised`, filled by the supervision bookkeeping step; its callers (the commit hook, commit-prune, the move report) ignore the new field
/**
 * The commit's steps ({@link COMMIT_STEPS}) run in order over the transaction's operations, each given what every step
 * before it wrote when it reads them, and adding to the state what a later step reads: what they stage, in order, and
 * the containers the prune removes. Writes nothing itself.
 *
 * With `collect`, the moves the commit does not follow (`MOVE_NOT_FOLLOWED`), the incoherent uuid references
 * (`REFERENCE_INCOHERENT`) and the writes inside a fix IED (`IED_FIXED_WRITTEN`) are listed in `refusals`, in the order
 * the commit judges them, instead of throwing the first;
 * every other refusal still throws. The rest of the plan then reads the commit as if the refused moves and references
 * were accepted. Without it (the commit), `refusals` is empty: the first throws.
 */
export async function planCommit(params: {
	operations: ReadonlyArray<Scl.Operation>
	query: Core.Query<Config>
	collect?: boolean
}): Promise<PlannedCommit> {
	const { operations, query, collect = false } = params
	// one set of the guard's reads for the whole commit: every step, cascade and preview read shares it
	const guard = createGuardReads(query, { transaction: operations })
	const staged = new Map<CommitStepName, readonly Scl.Operation[]>()
	const refusals: CommitRefusal[] = []
	let state: CommitState = {}
	for (const step of COMMIT_STEPS) {
		const plan: CommitPlan = { operations, query, guard, staged, state, collect }
		const writes = step.readsEarlier ? writesOf({ staged }) : NO_WRITES
		const result = await step.run({ plan, writes })
		staged.set(step.name, result.operations)
		// what an earlier step staged and a later one takes back is left out of the commit. A step reading earlier writes
		// may have read one taken back later: safe, since what is taken back are writes inside a fix IED, on which no later
		// step builds a write outside it
		for (const [name, ids] of result.withdrawn ?? []) {
			const kept = (staged.get(name) ?? []).filter(
				(operation) => !ids.has(recordOfOperation({ operation }).id),
			)
			staged.set(name, kept)
		}
		state = { ...state, ...result.state }
		refusals.push(...(result.refusals ?? []))
	}
	return {
		staged: [...staged.values()].flat(),
		stagedBy: staged,
		containers: [...(state.containers ?? [])],
		moveRemovals: [...(state.moveRemovals ?? [])],
		released: [...(state.released ?? [])],
		normalised: [...(state.normalised ?? [])],
		refusals,
		carried: state.movePlaces?.movedBy.size ?? 0,
		fixedKept: [...(state.fixedKept ?? [])],
		paramRevsNotRaised: [...(state.paramRevsNotRaised ?? [])],
		guard,
	}
}

/** What the steps run so far wrote: the record each left, by id, the last one written winning, and the ids deleted. */
function writesOf(params: {
	staged: ReadonlyMap<CommitStepName, readonly Scl.Operation[]>
}): StepWrites {
	const pending = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	const gone = new Set<string>()
	for (const operation of [...params.staged.values()].flat()) {
		if (operation.status === 'deleted') gone.add(operation.oldRecord.id)
		else pending.set(operation.newRecord.id, operation.newRecord)
	}
	return { pending, gone }
}
