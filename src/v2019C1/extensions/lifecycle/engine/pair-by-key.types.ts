import type { TargetIndexes } from './pair-by-target.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * What the key pass decided for an IED walk (`pairByKeyOnLineageMiss`): each source element paired by key with the
 * instance element it lands on (`pinnedMatches`, by record id), the instance uuid read as the source uuid it stands for
 * (`redirectedSourceUuids`), the key each pairing was made on (`keys`, by source record id), and the pairings made among
 * siblings sharing that key (`twins`).
 */
export type KeyPairings = {
	pinnedMatches: ReadonlyMap<string, string>
	redirectedSourceUuids: ReadonlyMap<string, string>
	keys: ReadonlyMap<string, string>
	/** The source elements paired among siblings of one key, in order (by record id): the report warns of each. */
	twins: ReadonlySet<string>
	/**
	 * Every source element the pass landed on an instance element, by lineage, by key or in order (by source record id,
	 * the instance record id; the roots left out): what `pinnedMatches` holds for the pairs made by key, and those
	 * the lineage found.
	 */
	matches: ReadonlyMap<string, string>
}

/**
 * What the key pass decided, and the instance elements the system tool made (no lineage) that a source element would have
 * paired with by its key, left out because `systemElementsPair` is false (`displaced`): by source record id, the instance
 * record id. The source element is added beside it.
 */
export type KeyPassResult = KeyPairings & {
	displaced: ReadonlyMap<string, string>
}

export type PairByKeyParams = {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
	/** The instance's elements by lineage under the scenario's key (`indexByMatchKey`). */
	index: ReadonlyMap<string, AnyTreeRecord>
	/** Every uuid the source holds: an instance lineage not among them names nothing the template holds. */
	sourceUuids: ReadonlySet<string>
	matchKey: MatchKey
	/**
	 * Whether an instance element carrying no lineage may pair. Under a real IED the update starts from, such an element is
	 * the system tool's own (it made it), never one an earlier version of the device file placed: left out (`false`).
	 * Elsewhere it may pair (`true`): in a specification IED an element of a fixed key is the specification's, and a pass
	 * between two versions of one file meets no such element.
	 */
	systemElementsPair: boolean
	/**
	 * Where each side's references find what they name, when the leg pairs a reference with no uuid of its own (a data set
	 * entry) with the instance reference naming the same data (the target brought across by this pass's own pairing, then
	 * the path it names), never with the one in the same position: read once by the caller, a tree shared between legs
	 * indexed once. Set for the two legs that pair a version of the device file with the one before it.
	 */
	targetIndexes?: TargetIndexes
}

/**
 * Where a source child lands for the key pass: the instance element (`record`, with the `key` it paired on when its
 * lineage missed, among twins or not), or none, an element the system tool made holding its key (`displaced`).
 */
export type KeyCounterpart = {
	record?: AnyTreeRecord
	key?: string
	amongTwins?: true
	displaced?: AnyTreeRecord
}
