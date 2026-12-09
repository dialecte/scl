import type { CommitRefusal } from './commit-plan.types'
import type { FixedKeptWrite } from './fixed-ieds.types'
import type { MoveRemoval } from './moves.types'
import type { PrunedEffect, PruneReason } from './prune-emptied-containers.types'
import type { ReleasedLNodeBinding } from './release-deleted-logical-nodes.types'
import type { Scl } from '@/v2019C1/config'
import type { ParamRevNotRaised } from '@/v2019C1/extensions/dataflow/transaction/param-rev.types'
import type { NamedIdentity } from '@/v2019C1/hooks/shared/element-identity.types'
import type { NotFollowedReference } from '@/v2019C1/hooks/shared/rename-by-name.types'
import type { NormalisedReferenceGroups } from '@/v2019C1/hooks/shared/stray-lnode-uuid.types'

/** An element by its tag and record id. */
export type CommitPrunedElement = { tagName: Scl.ElementsOf; id: string }

/** What names an element for a person, where its tag has it. */
export type CommitPrunedIdentity = NamedIdentity

/** A container the commit removes, with what it holds and what goes with it. */
export type CommitPrunedContainer = {
	element: CommitPrunedElement
	identity: CommitPrunedIdentity
	parent: CommitPrunedElement & { name?: string }
	/**
	 * The nearest element at or above it a reference path names, with that path (`S1/V1/B1` for a bay's Labels); absent
	 * when no element of its line is named in a path (a SubNetwork).
	 */
	owner?: CommitPrunedElement & { path: string }
	reason: PruneReason
	/**
	 * Every record it takes with it, its subtree in document order, another tool's data included; a container listed
	 * below it keeps its own records.
	 */
	holds: readonly Scl.RawRecord<Scl.ElementsOf>[]
	/** Outside it: the control blocks sending the data set it was, `cleared` of it and `revised` by the commit. */
	goesWith: readonly PrunedEffect[]
}

/** A type the commit removes as unused, with the records it holds. */
export type CommitPrunedType = {
	element: CommitPrunedElement
	identity: { id?: string }
	holds: readonly Scl.RawRecord<Scl.ElementsOf>[]
}

/**
 * What the commit will prune, read from the transaction's staged operations without writing: valid only for the staged
 * state it read (`stagedCount` operations).
 */
export type CommitPrune = {
	stagedCount: number
	containers: CommitPrunedContainer[]
	types: CommitPrunedType[]
	/** Each element the commit's moves remove, with why it goes. */
	moves: MoveRemoval[]
	/** Each LNode the commit releases from a logical node the transaction deleted. */
	released: ReleasedLNodeBinding[]
	/**
	 * Every move the commit does not follow and every incoherent uuid reference it refuses, in the order it judges them:
	 * listed with `{ collect: true }` (the commit then refuses with the first), empty otherwise.
	 */
	refusals: CommitRefusal[]
	/** Each behaviour variable the commit writes without the `lnodeUuid` that only repeated the LNode of its input or output. */
	normalised: NormalisedReferenceGroups[]
	/**
	 * What the commit leaves as it is inside an IED with the `fix` engineering right: each write a step of the commit would
	 * make there (`step`), each reference a rename of the transaction left there (`step: 'renames'`), and each fix IED an
	 * edit of the transaction would have stamped with the current SCD, once per IED (`step: 'minRequestedScdFiles'`).
	 */
	fixedKept: FixedKeptWrite[]
	/**
	 * Each reference naming a renamed element by its names alone that the rename left on the former name, because the
	 * names cannot tell it from another: a reference naming a renamed IED (by its IED attribute, its text: `attribute` is
	 * then `value`, or the `sIedName` of an `LNodeSpecNaming` naming a specification IED), access point (`apName`, `apRef`), control block (`cbName`) or logical device (`ldInst`), with the
	 * reason: another element of the renamed element's scope (another IED for `ied-name-shared`, which also judges the
	 * IED a reference names beside the renamed element) holds the old value at the rename or held it earlier in the
	 * transaction, or holds the new value at the rename. In the registry order of the referrer tags (an IED's `LNodeSpecNaming` first), then in document
	 * order; an element once per attribute it was left on; empty when the commit follows them all. Limits: only a record's
	 * first rename in the transaction is replayed (a later rename of the same record is not listed), and a logical device
	 * or control block moved to another IED after its rename is judged in its new place.
	 */
	notFollowed?: NotFollowedReference[]
	/**
	 * Each parameter revision the commit's subscription bookkeeping did not raise when it cleared a supervision (the
	 * revision is no `INT32`, or 10000 takes it past it): left as it is, with its value and why; absent when it raised them all.
	 */
	paramRevsNotRaised?: ParamRevNotRaised[]
}
