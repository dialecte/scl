import { staysDeletedIn } from './base-pairing'
import {
	countKeptEntries,
	entryOfDataSet,
	isSupervisionLn,
	keepsSupervision,
	readEntryRule,
} from './change-ownership'
import { contributesChild } from './contributed-children'
import { createConfRevBumpQueue, remapCopies, writeDataSetChange } from './data-set-order'
import {
	findDeletedDataReferrers,
	heldByDecision,
	writeDeletedDataReferrers,
} from './deleted-data-referrers'
import { matchChild } from './match-child'
import { collectUuids, indexByMatchKey } from './match-key'
import { findMovedInAdded, movableSourceUuids, topmostBelow, writeMoves } from './moved'
import { nameMatchOf } from './name-match-of'
import { editedAttributesOf } from './not-permitted'
import { pairByKeyOnLineageMiss } from './pair-by-key'
import { createPairingMemo } from './pairing-memo'
import { walkedChildrenOf } from './private-wrapper-walk'
import { readOwnerTypes, reconcilePrivateWrappers } from './private-wrappers'
import { isOwnEntry, isOwnWrapper, ownEntriesIn } from './project-file-entries'
import { projectOwnedAttributes } from './project-owned-attributes'
import { indexRedirectedSourceUuids, readRepeatedLNodeIdsOfWalk } from './reference-match'
import { acceptsRemoval, classifyUnmatched, classifyUnpairedReference } from './removal-base'
import { namesRemovedTarget, readRemovedTargets } from './removed-targets'
import { readTargetLineages } from './target-lineages'
import { attributeVerdictsOf } from './three-way'
import { createTypeComparison, typeChangesOf } from './type-change'
import { compareText, readValueOwnership, threeWayText } from './value-ownership'
import { visibleAttributes } from './visible-attributes'
import { landingParent } from './wrapper'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { KEEP_ON_ORPHAN_REFS } from '@/v2019C1/constants/reference-pairs'
import { importTypes } from '@/v2019C1/extensions/data-model/transaction'
import {
	assertNoIdentityCollision,
	resolvePlacementCollision,
} from '@/v2019C1/extensions/lifecycle/constraints'
import {
	numberedWith,
	splitNumber,
} from '@/v2019C1/extensions/lifecycle/constraints/resolve-unique-value'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { leaveOutUndeclaredNodes } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope'
import {
	readTemplateBlocks,
	writeConfRevBumps,
} from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import { DISPOSABLE_REFERENCE_TAGS } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { ConfRevBumpQueue } from './data-set-order.types'
import type { AcceptedIds, CollisionOverrides } from './decide.types'
import type { TextChange } from './diff.types'
import type { ChildMatch, PinnedMatches } from './match-child.types'
import type { PendingMove } from './moved.types'
import type { NameMatching, NameMatchOffer } from './pair-by-key.types'
import type { PlaceholderLineages } from './placeholder-lineages.types'
import type { ProjectFileUuid } from './project-file-entries.types'
import type { ReconcileBeforeRemovals } from './reconcile.types'
import type { ReconcileAdditions, ReconcileResult } from './reconcile.types'
import type { RedirectedSourceUuids, RepeatedLNodeIds } from './reference-match.types'
import type { RemovalBase } from './removal-base.types'
import type { RemovedTargets } from './removed-targets.types'
import type { TargetLineages } from './target-lineages.types'
import type { TypeFollowing } from './type-change.types'
import type { EditViews, ValueOwnership } from './value-ownership.types'
import type { Config } from '@/v2019C1/config'
import type { Scl } from '@/v2019C1/config'
import type {
	KeepNameTypesFrom,
	LogicalNodeRecord,
	TypeFollower,
} from '@/v2019C1/extensions/data-model/transaction'
import type { FindIdentityCollisionParams } from '@/v2019C1/extensions/lifecycle/constraints/find-identity-collision.types'
import type {
	Keeps,
	NotPermittedRule,
	SupervisionPolicy,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { TemplateBlocks } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.types'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { WrittenAttributes } from '@/v2019C1/extensions/lifecycle/transplant/transaction/primitives/clone-tree.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTrackedRecord, AnyTreeRecord, OmitEntry } from '@dialecte/core'

/**
 * Engine apply-core: reconcile an updated template subtree
 * (`sourceRootRef`) ONTO an existing instance (`instanceRootRef`) instead of
 * duplicating it. Elements match by `templateUuid` (= the source element's
 * `uuid`, immutable across template versions):
 *
 *  - matched element    -> update its user-visible attributes in place
 *  - new source element -> add its subtree under the matched parent
 *    (`transplant.deep` + `writeIdentity` stamp)
 *  - instance element whose template lineage no longer exists in the source
 *    -> delete
 *
 * This is the "project then diff" apply half: because the instance is already
 * in instance-space, comparing source (template) to instance is clean once
 * identity + the project-owned `name` are excluded. Deliberately scoped: no
 * reference reconciliation and no multi-instance anchor disambiguation yet.
 */

export async function reconcile(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		sourceRootRef: AnyRefOrRecord
		instanceRootRef: AnyRefOrRecord
		/**
		 * When present, only elements in these accepted record-id sets are written
		 * (full-track decision gating). Omit to apply every change (fast track).
		 */
		accepted?: AcceptedIds
		/**
		 * User-edited values per source element id (full track). Applied to a added
		 * element before its placement collision is resolved. Omit for auto-resolve only.
		 */
		overrides?: CollisionOverrides
		/** Per source record id, the attributes an added element is written with over the source's (`deep`). */
		writtenAttributes?: WrittenAttributes
		/** Type-dedup name authority for added subtrees, forwarded to `importTypes`. */
		keepNameTypesFrom?: KeepNameTypesFrom
		/** How instance elements match source: the scenario's key. */
		matchKey: MatchKey
		/** An added element whose name a sibling holds is numbered. */
		bumpsCollisions: boolean
		/** What tells an element the source dropped from one the project added: see `classifyUnmatched`. */
		removalBase: RemovalBase
		/** Whose names a matched element keeps: see `visibleAttributes`. */
		namesFollow: NamesFollow
		/**
		 * On a contribution: below a container of these tags the project already holds (one the contribution lands on), only
		 * the children of the tags listed are contributed; the rest is the container's own (a subnetwork's settings).
		 */
		contributedChildren?: ReadonlyMap<string, ReadonlySet<string>>
		/**
		 * On a contribution: below an element of these tags the project holds, the children of the tags listed take the
		 * source's text when it differs (an address value of a held connection the consumer did not leave out).
		 */
		rewrittenTexts?: ReadonlyMap<string, ReadonlySet<string>>
		/**
		 * Child tags to treat as BOUNDARIES: their subtrees are left untouched (not reconciled,
		 * added, or deleted) because another pass owns them (e.g. the topology frame reconcile
		 * delegates Application/Function to the fn/app cascade).
		 */
		omit?: readonly string[]
		/**
		 * Source elements mapped onto elements the project already holds: a reference of the instance
		 * to such a project element is the template's reference to the source element.
		 */
		redirectMappings?: readonly RedirectMapping[]
		/**
		 * The instance root is an element of the PROJECT that the source root is mapped onto (a shared
		 * element such as an `AllocationRole`), not an instance of it: its own attributes are never
		 * written. Only what the source contributes below it is reconciled: a named container lands on
		 * the project's container of the same name (whose attributes are the project's too), and
		 * nothing the element holds besides is removed.
		 */
		instanceRootIsProjectOwned?: boolean
		/**
		 * Never remove a reference child implicitly. Set for a SHARED element, whose other reference
		 * children belong to other primaries, other instances or the project itself: one is removed
		 * only when its removal was reported and accepted.
		 */
		keepLeftoverRefs?: boolean
		/**
		 * Source elements below the root whose counterpart is decided elsewhere (a structural level
		 * stands on the level its instance holds for it): matched to that element, or new.
		 */
		pinnedMatches?: PinnedMatches
		/**
		 * Reference children of the instance root's subtree that belong to ANOTHER instance of the same
		 * template (a shared element holds one reference per instance): never matched to a source child.
		 */
		foreignInstanceIds?: ReadonlySet<string>
		/**
		 * The source elements the instance's selection of functional variants leaves out (record ids): one matching
		 * nothing in the instance is neither listed nor written, at any depth; one the instance holds is compared as any.
		 */
		notSelected?: ReadonlySet<string>
		/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. Default none. */
		placeholderLineages?: PlaceholderLineages
		/** The source is the project itself (a copy): a uuid both name is one element, never a reference this walk wrote. */
		sourceIsProject?: boolean
		/**
		 * An update of an IED the project holds: the IED's `MinRequestedSCDFile` entry for the project's own file is the
		 * project's, never written nor removed (see `ProjectFileUuid`). Default: every entry reconciled as any element.
		 */
		projectFileUuid?: ProjectFileUuid
		/**
		 * Run once the walk has added and moved what it writes, before the removals: what a later pass moves out of a
		 * removed element (a primary of a process section) goes first, given what the walk added (a level it lands in).
		 */
		beforeRemovals?: ReconcileBeforeRemovals
		/** The values the project keeps that the consumer takes the template's for: see `Resolution.takeOver`. */
		takeOver?: TakeOvers
		/** What the update does with a project edit of a part only the device may change: see `Resolution.notPermitted`. */
		notPermitted?: NotPermittedRule
		/** The not-permitted edits the consumer keeps: see `Resolution.keep`. */
		keep?: Keeps
		/** The edits read once at the entry (`readEditViews`): not read again. */
		editViews?: EditViews | undefined
		/** Whether the update is given the version the IED was placed from, and it paired: resolved once by the caller. */
		checkedBase?: boolean
		/** What an update given no version does with the project's supervision: see `Resolution.supervision`. */
		supervision?: SupervisionPolicy
		/**
		 * The instance root is the source root's counterpart by decision, whatever its lineage says (an update started
		 * from the IED the consumer names): held, never removed, and an instance element carrying no lineage (the project
		 * made it) never pairs by key. Default: its lineage decides.
		 */
		pinnedRoot?: boolean
		/** What the report paired by name, as the consumer chose: see `NameMatching`. Default: none. */
		nameMatching?: NameMatching
		/** The guard's reads of the lifecycle call (absent: one set for this reconcile). */
		guard?: GuardReads
	} & ReconcileAdditions,
): Promise<ReconcileResult> {
	const {
		sourceQuery,
		sourceRootRef,
		instanceRootRef,
		accepted,
		overrides,
		keepNameTypesFrom,
		matchKey,
		identityMode,
		bumpsCollisions,
		omit,
	} = params
	const contributeOnly = params.contributeOnly ?? false
	const keepLeftoverRefs = contributeOnly || (params.keepLeftoverRefs ?? false)
	const withinProjectOwned = contributeOnly || (params.instanceRootIsProjectOwned ?? false)

	// each source record this reconcile ADDS and the copy made of it (root + descendants of each
	// grafted subtree). Matched elements are updated in place, so the consumer already keys them by
	// their own `instanceRef`; only additions are clones.
	const added: Scl.CloneMapping[] = []
	// where a contribution's identified source elements landed in the project
	const landedOn: RedirectMapping[] = []

	const sourceTree = await sourceQuery.any.getTree(sourceRootRef)
	const instanceTree = await tx.any.getTree(instanceRootRef)
	// nothing to reconcile on either side: nothing added, so `beforeRemovals` has nothing to place either
	if (!sourceTree || !instanceTree) return { cloneMappings: added, landedOn }
	// a terminal naming a node no file of the template holds is never added: the report left it out the same way
	const { notSelected } = leaveOutUndeclaredNodes({
		tree: sourceTree,
		notSelected: params.notSelected,
		omit,
	})

	const index = new Map<string, AnyTreeRecord>()
	await indexByMatchKey(tx, { node: instanceTree, index, matchKey })

	const sourceUuids = new Set<string>()
	await collectUuids(sourceQuery, { node: sourceTree, out: sourceUuids })
	// the types of the wrappers the newer version's own subtree holds, read once
	const ownerTypes = await readOwnerTypes({ sourceQuery, tree: sourceTree })

	const redirected = await indexRedirectedSourceUuids(tx, params.redirectMappings)
	// in an IED, what the template names by uuids the instance's lineages do not know, paired by key before the walk
	const basePairing =
		params.removalBase.kind === 'template-base' ? params.removalBase.pairing : undefined
	const byKey =
		basePairing?.keyPairings ??
		pairByKeyOnLineageMiss({
			sourceTree,
			instanceTree,
			index,
			sourceUuids,
			matchKey,
			// under a root the update starts from, an element the project made is never the source's
			systemElementsPair: !(params.pinnedRoot ?? false),
			nameMatch: nameMatchOf(params.nameMatching),
		})
	// what the caller decided wins over the key pass
	const redirectedSourceUuids = new Map([...byKey.redirectedSourceUuids, ...redirected])
	// the template's control blocks, by uuid, from its tree as held: a data set change raises the project's against them
	const templateBlocks = readTemplateBlocks({ sourceTree })
	// read before the first write: the references the instance held, as the report read them
	const targetLineages = await readTargetLineages(tx, {
		nodes: [instanceTree],
		matchKey,
		referrerTags: DISPOSABLE_REFERENCE_TAGS,
	})
	// the elements this update removes, read from the trees before the first write, as the report read them
	const removedTargets = await readRemovedTargets({
		sourceQuery,
		targetQuery: tx,
		sourceTree,
		instanceTree,
		sourceUuids,
		matchKey,
		removalBase: params.removalBase,
		targetLineages,
		keepsSupervision: keepsSupervision({
			supervision: params.supervision,
			removalBase: params.removalBase,
		}),
		pairedInstanceIds: new Set([...byKey.matches.keys(), ...byKey.matches.values()]),
	})
	// the behaviour variables repeating their own logical node, judged once on each side before the first write
	const repeatedLNodeIds = await readRepeatedLNodeIdsOfWalk({
		source: { query: sourceQuery, nodes: [sourceTree] },
		target: { query: tx, nodes: [instanceTree] },
	})
	// the matched elements whose type the template changed, brought in one import once the walk is done
	const typeFollowing: TypeFollowing = { comparison: createTypeComparison(), followers: [] }
	// a reference naming data the update deletes is written as its decision says, before the walk removes the data
	const referrers = await findDeletedDataReferrers(tx, {
		sourceQuery,
		sourceTree,
		instanceTree,
		sourceUuids,
		movable: movableSourceUuids({ sourceTree, omit, notSelected }),
		matchKey,
		removalBase: params.removalBase,
		typeComparison: typeFollowing.comparison,
		keyPairings: byKey,
		pinnedRoot: params.pinnedRoot ?? false,
		guard: params.guard,
	})
	// the configuration revisions the walk raises, written once it is done: an entry removed here raises its senders too
	const confRevBumps = createConfRevBumpQueue()
	const written = await writeDeletedDataReferrers(tx, { referrers, accepted })
	confRevBumps.defer(written.confRevBumps)
	// an input cleared above stays: the walk does not take its acceptance for the removal of a project element
	const walkAccepted = withoutIds({ accepted, ids: written.cleared })
	// what the project keeps of the template's values, as the report reads them
	const valueOwnership = await readValueOwnership(sourceQuery, {
		sourceTree,
		instanceTree,
		matchKey,
		takeOver: params.takeOver,
		notPermitted: params.notPermitted,
		keep: params.keep,
		editViews: params.editViews,
		basePairing,
		namesFollow: params.namesFollow,
		matches: byKey.matches,
		keepsSupervision: keepsSupervision({
			supervision: params.supervision,
			removalBase: params.removalBase,
		}),
		targetQuery: tx,
		typeComparison: typeFollowing.comparison,
	})
	// a fork: the references the newer revision re-targets onto an element the document now holds
	// a fork of the file itself: the re-target scope the update holds, read once at its entry, as the report read it
	const retargetUuids = 'holds' in params.removalBase ? params.removalBase.holds : undefined

	// root + descendants: update matched in place, add new
	if (!withinProjectOwned) {
		const renamed = await updateMatchedAttributes(tx, {
			sourceQuery,
			instanceRecord: instanceTree,
			sourceNode: sourceTree,
			accepted,
			overrides,
			namesFollow: params.namesFollow,
			retargetUuids,
			typeFollowing,
			valueOwnership,
		})
		await reconcilePrivateWrappers(tx, {
			sourceQuery,
			sourceNode: sourceTree,
			instanceRecord: instanceTree,
			accepted,
			removalBase: params.removalBase,
			ownerTypes,
		})
		// a name written that a sibling of the project already holds is numbered, as a placed element's is. A rename
		// writes editable fields only: a key it leaves colliding has none, the project held it so before
		if (renamed && bumpsCollisions) {
			await resolvePlacementCollision(tx, { ref: toRef(instanceTree) as Scl.Ref<Scl.ElementsOf> })
		}
	}
	// what an addition leaves colliding on a key nothing can change, read again once the removals are written
	const pendingCollisions: FindIdentityCollisionParams[] = []
	const moves: PendingMove[] = []
	await reconcileChildren(tx, {
		sourceQuery,
		sourceNode: sourceTree,
		instanceParent: instanceTree,
		removalBase: params.removalBase,
		checkedBase: params.checkedBase ?? false,
		ownerTypes,
		index,
		accepted: walkAccepted,
		overrides,
		keepNameTypesFrom,
		matchKey,
		targetLineages,
		removedTargets,
		repeatedLNodeIds,
		identityMode,
		bumpsCollisions,
		namesFollow: params.namesFollow,
		retargetUuids,
		omit,
		added,
		pendingCollisions,
		redirectedSourceUuids,
		templateBlocks,
		keepLeftoverRefs,
		withinProjectOwned,
		pinnedMatches: new Map([
			...byKey.pinnedMatches,
			...(basePairing?.pinned ?? []),
			...(params.pinnedMatches ?? []),
		]),
		keyPairings: new Map(
			[...byKey.keys].filter(([sourceId]) => !params.pinnedMatches?.has(sourceId)),
		),
		nameMatches: byKey.nameMatches,
		confRevBumps,
		foreignInstanceIds: params.foreignInstanceIds,
		// what the project deleted and the newer version left as the base had it is neither written nor listed
		notSelected: basePairing
			? new Set([
					...(notSelected ?? []),
					...staysDeletedIn({
						basePairing,
						deviceOwned: valueOwnership.notPermitted.deletions,
						fixedDataSets: valueOwnership.policy.fixedDataSets,
					}),
				])
			: notSelected,
		typeFollowing,
		valueOwnership,
		placeholderLineages: params.placeholderLineages ?? new Set(),
		contributeOnly,
		contributedChildren: params.contributedChildren,
		rewrittenTexts: params.rewrittenTexts,
		writtenAttributes: params.writtenAttributes,
		landedOn,
		sourceIsProject: params.sourceIsProject ?? false,
		projectFileUuid: params.projectFileUuid,
		moves,
	})
	// the moves, once what the walk adds is there to move into, before the removals: a removed parent never takes them
	await writeMoves(tx, { moves })
	// what a later pass moves out of what is removed, before the removals take it
	if (params.beforeRemovals) await params.beforeRemovals({ added })

	// removed from the template: delete instance elements whose lineage is gone. In a project-owned
	// element, an identified child the source does not know is another template's or the project's.
	if (!withinProjectOwned) {
		await deleteRemoved(tx, {
			instanceNode: instanceTree,
			sourceUuids,
			movedIds: new Set(moves.map((move) => move.instance.id)),
			held: heldByDecision({ byKey, instanceTree, pinnedRoot: params.pinnedRoot ?? false }),
			accepted,
			matchKey,
			removalBase: params.removalBase,
			omit,
			keepsSupervision: valueOwnership.policy.keepsSupervision,
		})
	}
	await writeConfRevBumps(tx, { bumps: confRevBumps.list() })
	// the types the matched elements take from the template, through its closure, once what it removes is gone
	if (typeFollowing.followers.length > 0) {
		await importTypes(tx, {
			sourceQuery,
			records: [],
			followers: typeFollowing.followers,
			keepNameTypesFrom,
		})
	}
	// what the template drops, or the project's own element whose removal is accepted, frees the key it held
	await assertNoPendingCollision(tx, { pending: pendingCollisions })
	// an entry a data set written again in order copied is named by its copy
	return {
		cloneMappings: remapCopies({ mappings: added, movedIds: confRevBumps.movedIds() }),
		landedOn,
		keyPairings: byKey,
	}
}

/**
 * Refuse an element an addition left colliding on a key none of whose fields can be changed, read as the reconcile
 * leaves it: one whose twin the same reconcile removed is no collision.
 */
async function assertNoPendingCollision(
	tx: Core.Transaction<Config>,
	params: { pending: readonly FindIdentityCollisionParams[] },
): Promise<void> {
	for (const placed of params.pending) {
		if (!(await tx.getRecord(placed.ref))) continue
		await assertNoIdentityCollision(tx, placed)
	}
}

async function reconcileChildren(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		sourceNode: AnyTreeRecord
		instanceParent: AnyTreeRecord
		index: Map<string, AnyTreeRecord>
		accepted: AcceptedIds | undefined
		overrides: CollisionOverrides | undefined
		keepNameTypesFrom: KeepNameTypesFrom | undefined
		matchKey: MatchKey
		/** The lineage of what the instance's references name, read once before the reconcile writes. */
		targetLineages: TargetLineages
		/** The uuids of the project's elements this update removes, read once before the reconcile writes. */
		removedTargets: RemovedTargets
		/** The behaviour variables repeating their own logical node, judged once before the reconcile writes. */
		repeatedLNodeIds: RepeatedLNodeIds
		/** The identity written on what is added; none on a contribution, finalized by the placement it is part of. */
		identityMode: ScenarioPolicy['identityMode'] | undefined
		bumpsCollisions: boolean
		namesFollow: NamesFollow
		/** In a fork of the file itself: the uuids a reference may be re-targeted onto (`RemovalBase`'s `holds`). */
		retargetUuids?: ReadonlySet<string>
		omit: readonly string[] | undefined
		/** Accumulates the clone mappings of every element added below here (root + subtree). */
		added: Scl.CloneMapping[]
		/** Accumulates the elements added below here that collide on a key nothing can change. */
		pendingCollisions: FindIdentityCollisionParams[]
		redirectedSourceUuids: RedirectedSourceUuids
		/** The template's control blocks by uuid: see `readTemplateBlocks`. */
		templateBlocks: TemplateBlocks
		keepLeftoverRefs: boolean
		/** The children sit in an element of the project a source element is mapped onto. */
		withinProjectOwned: boolean
		pinnedMatches?: PinnedMatches
		/** The key each source element the key pass pinned was paired on, by its record id. */
		keyPairings?: ReadonlyMap<string, string>
		/** What the key pass offered by name (`NameMatching`), by source record id: a paired one is written its lineage whole. */
		nameMatches?: ReadonlyMap<string, NameMatchOffer>
		/** The configuration revisions the walk raises, written once it is done. */
		confRevBumps: ConfRevBumpQueue
		foreignInstanceIds?: ReadonlySet<string>
		notSelected?: ReadonlySet<string>
		typeFollowing: TypeFollowing
		/** What the project keeps of the template's values: see `compareText`. */
		valueOwnership: ValueOwnership
		/** What tells an element the newer version dropped from one the project added: see `RemovalBase`. */
		removalBase: RemovalBase
		/** Whether every key-paired element follows the newer version's uuid: see `reconcile`. */
		checkedBase: boolean
		/** The `type`s of the wrappers the newer version's IED holds, read once: see `readOwnerTypes`. */
		ownerTypes: ReadonlySet<string>
		placeholderLineages: PlaceholderLineages
		/** A first placement onto the project's element: see `reconcile`. */
		contributeOnly: boolean
		/** On a contribution, the children of a held container it brings: see `reconcile`. */
		contributedChildren: ReadonlyMap<string, ReadonlySet<string>> | undefined
		/** On a contribution, the children of a held element whose text is written: see `reconcile`. */
		rewrittenTexts: ReadonlyMap<string, ReadonlySet<string>> | undefined
		/** The attributes an added element is written with: see `reconcile`. */
		writtenAttributes?: WrittenAttributes
		/** Accumulates, on a contribution, where its identified source elements landed. */
		landedOn: RedirectMapping[]
		/** The accepted moves the walk finds, written once it is done (`writeMoves`). */
		moves: PendingMove[]
		sourceIsProject: boolean
		/** The project's own file, whose entries are the project's: see `reconcile`. */
		projectFileUuid: ProjectFileUuid | undefined
	},
): Promise<void> {
	const {
		sourceQuery,
		sourceNode,
		instanceParent,
		index,
		accepted,
		overrides,
		keepNameTypesFrom,
		matchKey,
		identityMode,
		bumpsCollisions,
		namesFollow,
		omit,
		added,
		pendingCollisions,
		redirectedSourceUuids,
		keepLeftoverRefs,
		withinProjectOwned,
	} = params
	const matchedInstanceIds = new Set<string>()
	// the tags of the source children no child of the instance pairs with: the slots the template re-targeted
	const unpairedSourceTags = new Set<string>()
	// what is read of the instance's children while its source children are paired, read once
	const pairingMemo = createPairingMemo()
	// each source child paired, with the instance child it paired with: the order of a data set's entries
	const pairs = new Map<string, string>()
	// the tags of the children this walk removes: an entry removed changes its data set
	const removedTags: string[] = []
	// the children renamed here, numbered once every rename of this parent is written
	const renamedChildren: AnyTreeRecord[] = []
	for (const sourceChild of walkedChildrenOf({ node: sourceNode })) {
		// a boundary tag is owned by another pass (e.g. fn/app cascade) - leave it untouched
		if (omit?.includes(sourceChild.tagName)) continue
		// the entry for the project's own file is the project's: the newer version's is never written
		if (await isOwnEntry({ node: sourceChild, projectFileUuid: params.projectFileUuid })) continue
		// below a container the project holds, a contribution brings only the children it is told to
		if (
			params.contributeOnly &&
			!contributesChild({
				parentTag: sourceNode.tagName,
				childTag: sourceChild.tagName,
				contributedChildren: params.contributedChildren,
			})
		)
			continue
		// what the caller left out is neither listed nor written, a container the project holds included
		if (params.contributeOnly && params.notSelected?.has(sourceChild.id)) continue
		// The SAME matcher the diff (report) side uses, so apply pairs children identically: lineage
		// with the cross-type guard, reference identity (uuid then name), then positional fallback.
		const match = await matchChild(sourceQuery, {
			targetQuery: tx,
			sourceChild,
			instanceParent,
			index,
			matchedInstanceIds,
			matchKey,
			targetLineages: params.targetLineages,
			repeatedLNodeIds: params.repeatedLNodeIds,
			redirectedSourceUuids,
			matchContainersByName: withinProjectOwned,
			pinnedMatches: params.pinnedMatches,
			keyPairings: params.keyPairings,
			foreignInstanceIds: params.foreignInstanceIds,
			placeholderLineages: params.placeholderLineages,
			refsAlwaysAdded: params.contributeOnly,
			sourceIsProject: params.sourceIsProject,
			pairingMemo,
		})

		if (!match) unpairedSourceTags.add(sourceChild.tagName)
		if (match) {
			const matched = match.record
			matchedInstanceIds.add(matched.id)
			pairs.set(sourceChild.id, matched.id)
			// an element paired by key now names the template element it stands for, its group accepted (a fork keeps its
			// own uuid)
			if (
				match.pairedByKey !== undefined &&
				matchKey === 'templateUuid' &&
				// paired by name, the consumer's choice of the match is the consent: nothing else gates the lineage
				(params.nameMatches?.get(sourceChild.id)?.paired ||
					params.checkedBase ||
					!accepted ||
					accepted.instanceIds.has(matched.id))
			) {
				await restampLineage(tx, {
					sourceChild,
					matched,
					withOrigin: params.nameMatches?.get(sourceChild.id)?.paired !== undefined,
				})
			}
			if (params.contributeOnly)
				await recordLanding(tx, { sourceQuery, sourceChild, match, landedOn: params.landedOn })
			// a value of the project the newer version gives otherwise takes its text, the consumer not having left it out
			if (
				params.contributeOnly &&
				params.rewrittenTexts?.get(sourceNode.tagName)?.has(sourceChild.tagName) &&
				sourceChild.value !== matched.value
			)
				await tx.any.update(matched, { value: sourceChild.value })
			// a container found by its name is the project's own: its attributes are not written; on a first placement
			// nothing the project holds is rewritten
			const isProjectContainer =
				params.contributeOnly ||
				(withinProjectOwned &&
					!DISPOSABLE_REFERENCE_TAGS.has(sourceChild.tagName) &&
					!(await carriesLineageOf(tx, {
						sourceQuery,
						sourceNode: sourceChild,
						matched,
						matchKey,
					})))
			if (!isProjectContainer) {
				const renamed = await updateMatchedAttributes(tx, {
					sourceQuery,
					instanceRecord: matched,
					sourceNode: sourceChild,
					accepted,
					overrides,
					namesFollow,
					retargetUuids: params.retargetUuids,
					redirected: params.redirectedSourceUuids,
					typeFollowing: params.typeFollowing,
					valueOwnership: params.valueOwnership,
				})
				if (renamed) renamedChildren.push(matched)
				await reconcilePrivateWrappers(tx, {
					sourceQuery,
					sourceNode: sourceChild,
					instanceRecord: matched,
					accepted,
					removalBase: params.removalBase,
					ownerTypes: params.ownerTypes,
				})
			}
			await reconcileChildren(tx, {
				sourceQuery,
				sourceNode: sourceChild,
				instanceParent: matched,
				removalBase: params.removalBase,
				checkedBase: params.checkedBase,
				ownerTypes: params.ownerTypes,
				index,
				accepted,
				overrides,
				keepNameTypesFrom,
				matchKey,
				targetLineages: params.targetLineages,
				removedTargets: params.removedTargets,
				repeatedLNodeIds: params.repeatedLNodeIds,
				identityMode,
				bumpsCollisions,
				namesFollow,
				retargetUuids: params.retargetUuids,
				omit,
				added,
				pendingCollisions,
				redirectedSourceUuids,
				templateBlocks: params.templateBlocks,
				keepLeftoverRefs,
				withinProjectOwned,
				pinnedMatches: params.pinnedMatches,
				keyPairings: params.keyPairings,
				nameMatches: params.nameMatches,
				confRevBumps: params.confRevBumps,
				foreignInstanceIds: params.foreignInstanceIds,
				notSelected: params.notSelected,
				typeFollowing: params.typeFollowing,
				valueOwnership: params.valueOwnership,
				placeholderLineages: params.placeholderLineages,
				contributeOnly: params.contributeOnly,
				contributedChildren: params.contributedChildren,
				rewrittenTexts: params.rewrittenTexts,
				writtenAttributes: params.writtenAttributes,
				landedOn: params.landedOn,
				sourceIsProject: params.sourceIsProject,
				projectFileUuid: params.projectFileUuid,
				moves: params.moves,
			})
			// paired with an element under another parent: the source moved it here, written after the walk
			if (
				!instanceParent.tree.some((child) => child.id === matched.id) &&
				(!accepted || accepted.sourceIds.has(sourceChild.id))
			) {
				// dialecte-allow argument-mutation: the walk's accumulator of accepted moves, as `added`
				params.moves.push({
					instance: matched,
					parent: toRef(instanceParent) as Scl.Ref<Scl.ElementsOf>,
				})
			}
			continue
		}

		// add a new template element (with its subtree/companions via deep) — up to the boundary tags,
		// which their own pass places
		// what the instance's selection of variants leaves out is not added, nor what it consumed below an addition
		if (params.notSelected?.has(sourceChild.id)) continue
		if (accepted && !accepted.sourceIds.has(sourceChild.id)) continue
		// entries for the project's own file only, where the IED holds none: nothing of them is added
		if (await isOwnWrapper({ node: sourceChild, projectFileUuid: params.projectFileUuid })) continue

		// what the source holds in a wrapper lands in the instance's wrapper of its type
		const targetParent = await landingParent(tx, { sourceQuery, sourceChild, instanceParent })
		// what the added subtree holds that the instance holds elsewhere moves into the clone, never cloned twice
		const movedInside = findMovedInAdded({
			node: sourceChild,
			index,
			omit,
			notSelected: params.notSelected,
		})
		// nor the entries for the project's own file it holds
		const ownEntries = await ownEntriesIn({
			node: sourceChild,
			projectFileUuid: params.projectFileUuid,
		})
		const leaveOut =
			movedInside.length > 0 || ownEntries.length > 0
				? new Set([
						...(params.notSelected ?? []),
						...movedInside.map((moved) => moved.source.id),
						...ownEntries,
					])
				: params.notSelected
		const { cloneMappings } = await deep(tx, {
			sourceQuery,
			ref: toRef(sourceChild) as unknown as Scl.Ref<Scl.ElementsOf>,
			targetParent: toRef(targetParent) as unknown as Scl.Ref<Scl.ElementsOf>,
			...(omit ? { omit: [...omit] as OmitEntry<Config>[] } : {}),
			// a contribution pours shared elements and a level's own content: the types are the placement's to bring
			withTypes: params.contributeOnly ? false : { keepNameFrom: keepNameTypesFrom },
			leaveOut,
			attributes: params.writtenAttributes,
		})
		for (const moved of movedInside) {
			if (accepted && !accepted.sourceIds.has(moved.source.id)) continue
			const parent = cloneMappings.find(
				(mapping) => mapping.source.id === moved.sourceParent.id,
			)?.target
			// the move depends on the addition of its parent: the decisions are checked before anything is written
			if (!parent) {
				return throwDialecteError('ASSERTION_FAILED', {
					detail: `the move of ${moved.instance.tagName} "${moved.instance.id}" found no clone of its new parent ${moved.sourceParent.tagName} "${moved.sourceParent.id}"`,
				})
			}
			// what the moved element itself changes is written as for any element paired in place: a rename riding on the
			// move, its text, what it holds
			await updateMatchedAttributes(tx, {
				sourceQuery,
				instanceRecord: moved.instance,
				sourceNode: moved.source,
				accepted,
				overrides,
				namesFollow,
				retargetUuids: params.retargetUuids,
				redirected: params.redirectedSourceUuids,
				typeFollowing: params.typeFollowing,
				valueOwnership: params.valueOwnership,
			})
			await reconcilePrivateWrappers(tx, {
				sourceQuery,
				sourceNode: moved.source,
				instanceRecord: moved.instance,
				accepted,
				removalBase: params.removalBase,
				ownerTypes: params.ownerTypes,
			})
			await reconcileChildren(tx, {
				...params,
				sourceNode: moved.source,
				instanceParent: moved.instance,
			})
			// dialecte-allow argument-mutation: the walk's accumulator of accepted moves, as `added`
			params.moves.push({ instance: moved.instance, parent: parent as Scl.Ref<Scl.ElementsOf> })
		}
		// keep the clone mappings of the whole grafted subtree (ids are stable; the collision
		// bump below only edits the added root's name, never its id).
		added.push(...cloneMappings)
		// stamp/preserve keep the fresh clone uuid + repoint refs; keep/fork converges to the
		// source revision's uuids (no remap) — the shared finalization owns that split.
		if (identityMode) await finalizeClonedIdentity(tx, { cloneMappings, mode: identityMode })

		// validate the added element against its instance-parent context: apply any
		// user edit then auto-resolve a name collision among siblings (schema constraint)
		const addRoot = cloneMappings.find((mapping) => mapping.source.id === sourceChild.id)
		// declined to match the project's element of its name: added beside it, named apart
		if (addRoot && params.nameMatches?.get(sourceChild.id)?.declined) {
			await nameApart(tx, { added: addRoot.target, siblings: instanceParent.tree })
		}
		if (addRoot) {
			const parentRef = toRef(instanceParent) as unknown as Scl.Ref<Scl.ElementsOf>
			const outcome = bumpsCollisions
				? await resolvePlacementCollision(tx, {
						ref: addRoot.target,
						parentRef,
						overrides: overrides?.get(sourceChild.id),
					})
				: undefined
			// a key nothing can change is refused, but only as the reconcile leaves it (its removals written); a caller
			// numbering nothing (no scenario does today) has its additions checked the same way
			if (!outcome || outcome.status === 'unresolvable') {
				pendingCollisions.push({ ref: addRoot.target, parentRef })
			}
		}
	}

	// a name written that a sibling already holds is numbered, as a placed element's is — once every rename of the
	// parent is written, so two children trading names need no number (`numberRenames` says the same in the report).
	// A key a rename leaves colliding has no editable field: the project held it so before
	for (const renamed of bumpsCollisions ? renamedChildren : []) {
		await resolvePlacementCollision(tx, { ref: toRef(renamed) as Scl.Ref<Scl.ElementsOf> })
	}

	// Unmatched instance children with no lineage under the scenario's key:
	//  - a REFERENCE (link) tag = a dropped link → removed (fast track removes it; the
	//    full track gates on the removed node's acceptance);
	//  - an IED's data-flow reference (`classifyUnpairedReference`) and any other tag = an
	//    author-added TARGET-ONLY element → preserved by default and
	//    removed ONLY when its own decision group is explicitly accepted.
	// Identified removals (lineage gone) are handled by `deleteRemoved`.
	const entryRule =
		sourceNode.tagName === 'DataSet'
			? readEntryRule({
					policy: params.valueOwnership.policy,
					dataSet: sourceNode,
					unmatchedEntries: countKeptEntries({
						dataSet: instanceParent,
						matchedInstanceIds,
						removalBase: params.removalBase,
					}),
				})
			: undefined
	for (const instanceChild of instanceParent.tree) {
		if (
			matchedInstanceIds.has(instanceChild.id) ||
			params.foreignInstanceIds?.has(instanceChild.id)
		)
			continue
		// a boundary tag is owned by another pass - never delete it here
		if (omit?.includes(instanceChild.tagName)) continue
		// the entry for the project's own file is the project's: never removed
		if (await isOwnEntry({ node: instanceChild, projectFileUuid: params.projectFileUuid })) continue
		// a value of a setting group the newer version gives every group one value for: its value is written when it comes to
		// that (`threeWay.groups`)
		const groupText = params.valueOwnership.threeWay.groups.get(instanceChild.id)
		if (groupText) {
			const compared = threeWayText({
				textChange: { before: groupText.mine, after: groupText.theirs },
				item: groupText,
				ownership: params.valueOwnership,
				instanceId: instanceChild.id,
			})
			if (compared.textChange) await tx.any.update(instanceChild, { value: groupText.theirs })
			continue
		}
		// the device's supervision limits: the logical node the project made that they do not admit goes whatever the
		// decisions, the last one of a category they keep stays
		const refusedSupervision = params.valueOwnership.supervision.refused.has(instanceChild.id)
		if (params.valueOwnership.supervision.keptLast.has(instanceChild.id)) continue
		const lineage = await tx.any.getAttribute(instanceChild, { name: matchKey })
		if (lineage) continue
		if (
			DISPOSABLE_REFERENCE_TAGS.has(instanceChild.tagName) &&
			!KEEP_ON_ORPHAN_REFS.has(instanceChild.tagName) &&
			classifyUnpairedReference({
				tagName: instanceChild.tagName,
				removalBase: params.removalBase,
				slotReplaced: unpairedSourceTags.has(instanceChild.tagName),
				namesRemoved: namesRemovedTarget({
					node: instanceChild,
					removedTargets: params.removedTargets,
				}),
			}) === 'removed'
		) {
			// a shared element's other links are not this template's to drop: explicit accept only
			if (keepLeftoverRefs && !accepted) continue
			if (accepted && !accepted.instanceIds.has(instanceChild.id)) continue
		} else if (refusedSupervision) {
			// removed whatever the decisions: the device states which supervision logical nodes the system tool may hold
		} else if (entryOfDataSet({ child: instanceChild, dataSet: sourceNode }) && entryRule) {
			// the newer version's entries are the data set the device fixes, or the most it may hold (`maxAttributes`): an
			// entry the project kept goes whatever the decisions, the device states that structure
		} else if (params.valueOwnership.lostData.has(instanceChild.id)) {
			// data the type the template gives its logical node no longer holds goes with the type change, unless skipped
			if (accepted && !accepted.instanceIds.has(instanceChild.id)) continue
		} else {
			// never remove an author addition implicitly — require an explicit accept
			if (!accepted || !accepted.instanceIds.has(instanceChild.id)) continue
		}

		const live = await tx.any.getRecord(instanceChild)
		if (live) {
			await tx.any.delete(instanceChild)
			removedTags.push(instanceChild.tagName)
		}
	}

	// a data set's entries in the template's order (the order the data is sent in), its control blocks raised when an
	// entry changed; a first
	// placement rewrites nothing the project holds, as the report lists no order change there
	if (params.contributeOnly) return
	await writeDataSetChange(tx, {
		sourceNode,
		instanceParent,
		pairs,
		added: params.added,
		removedTags,
		accepted,
		confRevBumps: params.confRevBumps,
		matchKey,
		redirectedSourceUuids: params.redirectedSourceUuids ?? new Map(),
		templateBlocks: params.templateBlocks,
	})
}

/** Record where an identified source element of a contribution landed, when the element it landed on is another. */
async function recordLanding(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		sourceChild: AnyTreeRecord
		match: ChildMatch
		landedOn: RedirectMapping[]
	},
): Promise<void> {
	const { sourceQuery, sourceChild, match, landedOn } = params
	const sourceUuid = await sourceQuery.any.getAttribute(sourceChild, { name: 'uuid' })
	if (!sourceUuid) return
	const landedUuid = await tx.any.getAttribute(match.record, { name: 'uuid' })
	if (landedUuid === sourceUuid) return
	landedOn.push({ sourceUuid, target: toRef(match.record) as Scl.Ref<Scl.ElementsOf> })
}

/** Whether an instance element was created from a source element: it carries its uuid as lineage. */
async function carriesLineageOf(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		sourceNode: AnyTreeRecord
		matched: AnyTreeRecord
		matchKey: MatchKey
	},
): Promise<boolean> {
	const { sourceQuery, sourceNode, matched, matchKey } = params
	const sourceUuid = await sourceQuery.any.getAttribute(sourceNode, { name: 'uuid' })
	if (!sourceUuid) return false
	const lineage = await tx.any.getAttribute(matched, { name: matchKey })
	return lineage === sourceUuid
}

async function deleteRemoved(
	tx: Core.Transaction<Config>,
	params: {
		instanceNode: AnyTreeRecord
		sourceUuids: ReadonlySet<string>
		accepted: AcceptedIds | undefined
		matchKey: MatchKey
		removalBase: RemovalBase
		omit: readonly string[] | undefined
		/** The instance elements held by the template whatever their lineage says (`heldByDecision`). */
		held: ReadonlySet<string>
		/** The instance elements the walk moved: out of what a removal takes, their own removals collected. */
		movedIds: ReadonlySet<string>
		keepsSupervision: boolean
	},
): Promise<void> {
	const { instanceNode, sourceUuids, accepted, matchKey, removalBase, omit } = params
	const toDelete: AnyTreeRecord[] = []
	await collectRemoved(tx, {
		node: instanceNode,
		sourceUuids,
		held: params.held,
		accepted,
		matchKey,
		removalBase,
		omit,
		movedIds: params.movedIds,
		keepsSupervision: params.keepsSupervision,
		out: toDelete,
	})

	for (const record of toDelete) {
		// Idempotent: deleting a parent cascades its children, so a later child
		// ref may already be gone.
		const live = await tx.any.getRecord(record)
		if (live) await tx.any.delete(record)
	}
}

async function collectRemoved(
	tx: Core.Transaction<Config>,
	params: {
		node: AnyTreeRecord
		sourceUuids: ReadonlySet<string>
		held: ReadonlySet<string>
		accepted: AcceptedIds | undefined
		matchKey: MatchKey
		removalBase: RemovalBase
		omit: readonly string[] | undefined
		movedIds: ReadonlySet<string>
		keepsSupervision: boolean
		out: AnyTreeRecord[]
	},
): Promise<void> {
	const { node, sourceUuids, accepted, matchKey, removalBase, omit, movedIds, out } = params
	// a boundary subtree is owned by another pass - do not delete or descend into it
	if (omit?.includes(node.tagName)) return
	const lineage = await tx.any.getAttribute(node, { name: matchKey })
	// given the version the IED was placed from, the pairing tells what the newer version dropped, lineage or none
	const unmatched =
		lineage || removalBase.kind === 'template-base'
			? classifyUnmatched({
					tagName: node.tagName,
					lineage,
					inSource: sourceUuids.has(lineage) || params.held.has(node.id),
					removalBase,
					instanceId: node.id,
					keepsOwn: params.keepsSupervision && isSupervisionLn(node),
				})
			: 'still-held'
	// one atomic group, its subtree cascading with it (do not descend): a removal is written unless it was
	// skipped, an element of the project's own only when its removal was accepted
	// what the walk moved out of it left before the delete: its own removals are collected where it now is
	const below =
		unmatched === 'still-held'
			? node.tree
			: topmostBelow({ node, picks: (child) => movedIds.has(child.id) })
	if (unmatched !== 'still-held' && acceptsRemoval({ change: unmatched, id: node.id, accepted }))
		// dialecte-allow argument-mutation: the walk's accumulator of the removals to write, filled as it walks
		out.push(node)
	for (const child of below) {
		await collectRemoved(tx, { ...params, node: child })
	}
}

/**
 * Write the template's visible attributes on a matched element, and list it to follow the type the template names when
 * it changed. Returns whether its name was written.
 */
async function updateMatchedAttributes(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		instanceRecord: AnyTreeRecord
		sourceNode: AnyTreeRecord
		accepted?: AcceptedIds
		overrides?: CollisionOverrides
		namesFollow: NamesFollow
		retargetUuids?: ReadonlySet<string>
		/** What the walk paired by uuid or key: see `ReferenceRetargets.redirected`. */
		redirected?: RedirectedSourceUuids
		typeFollowing: TypeFollowing
		valueOwnership: ValueOwnership
	},
): Promise<boolean> {
	const { sourceQuery, instanceRecord, sourceNode, accepted, overrides, namesFollow } = params
	const { retargetUuids, redirected } = params
	if (accepted && !accepted.sourceIds.has(sourceNode.id)) return false

	// The template's attributes, with the user's value edits overlaid (so an in-place
	// update honors an edited `desc`/`name` just like a freshly added element does).
	const sourceAttributes = await sourceQuery.any.getAttributes(sourceNode)
	const instanceAttributes = await tx.any.getAttributes(instanceRecord)
	const desired = {
		...visibleAttributes({
			record: sourceNode,
			attributes: sourceAttributes,
			counterpartAttributes: instanceAttributes,
			namesFollow,
			...(retargetUuids
				? { retargets: { uuids: retargetUuids, sourceIs: 'attributes', redirected } }
				: {}),
		}),
		...overrides?.get(sourceNode.id),
	}
	const current = visibleAttributes({
		record: instanceRecord,
		attributes: instanceAttributes,
		counterpartAttributes: sourceAttributes,
		namesFollow,
		...(retargetUuids
			? { retargets: { uuids: retargetUuids, sourceIs: 'counterpart', redirected } }
			: {}),
	})
	const verdicts = attributeVerdictsOf({
		view: params.valueOwnership.threeWay,
		instanceId: instanceRecord.id,
	})
	// what the project owns on the element (a bound LNode's implementation and type) is never
	// written, even when a user edit overlaid above lists it
	const owned = projectOwnedAttributes({
		tagName: instanceRecord.tagName,
		instanceAttributes,
		sourceAttributes,
		sourceRecord: sourceNode,
		namesFollow,
		bindingFollows: retargetUuids !== undefined,
		projectNamesLogicalDevices: params.valueOwnership.projectNamesLogicalDevices,
		systemSettings: params.valueOwnership.policy.configurable.get(sourceNode.id),
		notPermittedKept: new Set(
			editedAttributesOf({
				edits: params.valueOwnership.notPermitted,
				instanceId: instanceRecord.id,
			}).kept.keys(),
		),
		takenOver:
			params.valueOwnership.takeOver.all ||
			params.valueOwnership.takeOver.ids.has(instanceRecord.id),
		threeWayNames: new Set(verdicts.keys()),
	})

	// Union of both sides: a name present on the template overwrites, a name the
	// template dropped (present on the instance, absent from `desired`) is cleared
	// (`undefined` removes it) — otherwise a reconcile would leave a stale instance value.
	const updates: Record<string, string | undefined> = {}
	for (const name of new Set([...Object.keys(desired), ...Object.keys(current)])) {
		// a template value equal to its schema default is folded out of `desired` to compare, but written as the
		// template holds it: a required attribute with a fixed value is never removed
		const next = name in desired ? desired[name] : sourceAttributes[name]
		if (owned.attributes.has(name)) continue
		if (current[name] !== next) updates[name] = next
	}
	// the shared attributes the update writes, given the version the IED was placed from: the newer version's
	for (const [name, verdict] of verdicts) {
		if (verdict.verdict !== 'write') continue
		const next = name in desired ? desired[name] : sourceAttributes[name]
		if (current[name] !== next) updates[name] = next
	}

	// a text the template changed is written as an attribute is, in the same update — but a value the project may set
	// keeps the project's, unless taken over
	const { textChange } = compareText({
		sourceNode,
		instanceNode: instanceRecord,
		ownership: params.valueOwnership,
	})
	const changesAttributes = Object.keys(updates).length > 0
	if (changesAttributes || textChange) {
		// `update` removes an attribute on an `undefined` value; the AnyTransaction param is
		// typed string-only, so cast the dynamic map (matches the repo's `as Record` pattern).
		await tx.any.update(instanceRecord, {
			...(changesAttributes ? { attributes: updates as Record<string, string> } : {}),
			...(textChange
				? { value: writtenText({ sourceNode, textChange, ownership: params.valueOwnership }) }
				: {}),
		})
	}
	await listTypeFollower(tx, {
		sourceQuery,
		instanceRecord,
		sourceNode,
		accepted,
		typeFollowing: params.typeFollowing,
	})
	// the update went through the transaction: every path naming a renamed element follows
	return 'name' in updates
}

/**
 * List a matched element to follow the type its template element names, when the type differs and its change is the
 * update's to write: the report listed it in an accepted group (any change, called with no gate). A type the project
 * keeps (a bound LNode, on the consumer's word) is never listed there: the report reads that word, the gate follows it.
 */
async function listTypeFollower(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		instanceRecord: AnyTreeRecord
		sourceNode: AnyTreeRecord
		accepted: AcceptedIds | undefined
		typeFollowing: TypeFollowing
	},
): Promise<void> {
	const { sourceQuery, instanceRecord, sourceNode, accepted, typeFollowing } = params
	if (accepted && !accepted.typeChangeIds.has(sourceNode.id)) return
	const changes = await typeChangesOf(sourceQuery, {
		targetQuery: tx,
		sourceNode,
		instanceNode: instanceRecord,
		comparison: typeFollowing.comparison,
	})
	if (changes.length === 0) return
	typeFollowing.followers.push({
		source: sourceNode as unknown as LogicalNodeRecord,
		target: toRef(instanceRecord) as TypeFollower['target'],
	})
}

/**
 * Number the name of an element added beside the project's own of that name, as the engine numbers a name (`<name>_1`):
 * the first free among its siblings of the same tag, read from the tree as held.
 */
async function nameApart(
	tx: Core.Transaction<Config>,
	params: { added: Scl.Ref<Scl.ElementsOf>; siblings: readonly AnyTreeRecord[] },
): Promise<void> {
	const { added, siblings } = params
	const held = siblings.filter((sibling) => sibling.tagName === added.tagName)
	const taken = new Set(
		held.map((sibling) => readAttribute({ record: sibling, name: 'name', defaults: 'none' })),
	)
	const addedRecord = await tx.getRecord(added)
	const name = addedRecord
		? readAttribute({ record: addedRecord, name: 'name', defaults: 'none' })
		: ''
	if (!name || !taken.has(name)) return
	const { stem, next } = splitNumber(name)
	let number = next
	while (taken.has(numberedWith({ stem, number }))) number++
	await tx.any.update(added, { attributes: { name: numberedWith({ stem, number }) } })
}

/**
 * Write the template element's uuid as the lineage of the instance element paired with it by key. Paired by name
 * (`withOrigin`), the element also takes the template element's origin: its `originUuid`, else its `templateUuid`.
 */
export async function restampLineage(
	tx: Core.Transaction<Config>,
	params: { sourceChild: AnyTrackedRecord; matched: AnyTrackedRecord; withOrigin: boolean },
): Promise<void> {
	const sourceUuid = readAttribute({ record: params.sourceChild, name: 'uuid', defaults: 'none' })
	if (!sourceUuid) return
	const { sourceChild, matched } = params
	const attributes: Record<string, string> = {}
	if (readAttribute({ record: matched, name: 'templateUuid', defaults: 'none' }) !== sourceUuid)
		attributes.templateUuid = sourceUuid
	if (params.withOrigin) {
		const origin =
			readAttribute({ record: sourceChild, name: 'originUuid', defaults: 'none' }) ||
			readAttribute({ record: sourceChild, name: 'templateUuid', defaults: 'none' })
		if (
			origin &&
			readAttribute({ record: matched, name: 'originUuid', defaults: 'none' }) !== origin
		)
			attributes.originUuid = origin
	}
	// already naming them: nothing to write
	if (Object.keys(attributes).length === 0) return
	await tx.any.update(matched, { attributes })
}

/** Accepted ids without some instance ids; undefined (every change written) stays undefined. */
function withoutIds(params: {
	accepted: AcceptedIds | undefined
	ids: ReadonlySet<string>
}): AcceptedIds | undefined {
	const { accepted, ids } = params
	if (!accepted || ids.size === 0) return accepted
	return {
		...accepted,
		instanceIds: new Set([...accepted.instanceIds].filter((id) => !ids.has(id))),
	}
}

/** The text written for a text the template changed: the template's, or the project's name plate revision raised. */
function writtenText(params: {
	sourceNode: AnyTreeRecord
	textChange: TextChange
	ownership: ValueOwnership
}): string {
	const { sourceNode, textChange, ownership } = params
	return ownership.revisionRaises.get(sourceNode.id)?.kind === 'raise'
		? textChange.after
		: (ownership.threeWay.values.get(sourceNode.id)?.after ?? sourceNode.value)
}
