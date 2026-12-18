import {
	emptiedContainers,
	emptiedTypeContainers,
	lnodeNamings,
	movedRoots,
	moves,
	noChildLeftBehind,
	objectReferenceValues,
	pathReferences,
	releasedLNodes,
	repeatedLNodeUuids,
	tupleNames,
	tupleReferences,
	unusedTypes,
	uuidReferences,
} from './commit-steps'
import { fixedIeds } from './fixed-ieds'
import { minRequestedScdFiles } from './min-requested-scd-files'
import { receivedIedSections } from './received-ied-sections'
import { subscriptionBookkeeping } from './subscription-bookkeeping'

import type { CommitStep } from './commit-plan.types'

/**
 * The steps of the commit, in the order they run. Each with `readsEarlier` reads what every step before it wrote; the
 * moved roots read the transaction's operations only (first: a refused move stops the commit before anything is read
 * for the others). The containers emptied are pruned before the types, so the type prune judges the names over what
 * every cascade of the commit left; the containers that prune empties in turn (a `DataTypeTemplates` holding only the
 * types it removes) go in a second pass after it. Then the LN links and addresses of an IED received from another project
 * are guarded, and last an IED with the `fix` engineering right (or received with `dataflow`): a write of the
 * transaction there refuses the commit, one of a step is taken back.
 */
export const COMMIT_STEPS: readonly CommitStep[] = [
	{ name: 'movedRoots', readsEarlier: false, run: movedRoots },
	{ name: 'lnodeNamings', readsEarlier: true, run: lnodeNamings },
	{ name: 'tupleNames', readsEarlier: true, run: tupleNames },
	{ name: 'tupleReferences', readsEarlier: true, run: tupleReferences },
	{ name: 'pathReferences', readsEarlier: true, run: pathReferences },
	// reads the transaction's operations only (no earlier step renames); `true` keeps every step after the moved roots alike
	{ name: 'objectReferenceValues', readsEarlier: true, run: objectReferenceValues },
	{ name: 'moves', readsEarlier: true, run: moves },
	{ name: 'releasedLNodes', readsEarlier: true, run: releasedLNodes },
	{ name: 'repeatedLNodeUuids', readsEarlier: true, run: repeatedLNodeUuids },
	// Bookkeeping reads normalized bindings and leaves its cleanup for UUID validation and pruning.
	{ name: 'subscriptionBookkeeping', readsEarlier: true, run: subscriptionBookkeeping },
	{ name: 'uuidReferences', readsEarlier: true, run: uuidReferences },
	{ name: 'emptiedContainers', readsEarlier: true, run: emptiedContainers },
	{ name: 'unusedTypes', readsEarlier: true, run: unusedTypes },
	{ name: 'emptiedTypeContainers', readsEarlier: true, run: emptiedTypeContainers },
	{ name: 'noChildLeftBehind', readsEarlier: true, run: noChildLeftBehind },
	// the IEDs the follow-up writes above reach are stamped with the current SCD, once each
	{ name: 'minRequestedScdFiles', readsEarlier: true, run: minRequestedScdFiles },
	// the LN links and addresses of a received IED: refused, or taken back from the steps above
	{ name: 'receivedIedSections', readsEarlier: true, run: receivedIedSections },
	// last: it reads every write of the commit, and takes back what the steps above would write inside a fix IED
	{ name: 'fixedIeds', readsEarlier: true, run: fixedIeds },
]
