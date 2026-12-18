import { staysDeletedIn } from './base-pairing'
import {
	countKeptEntries,
	entryOfDataSet,
	isSupervisionLn,
	keepsSupervision,
	readEntryRule,
} from './change-ownership'
import { EVERY_ATTRIBUTE } from './change-ownership.constants'
import { contributesChild } from './contributed-children'
import { readDataSetChange } from './data-set-order'
import { groupDeletedDataReferrers } from './deleted-data-groups'
import { findDeletedDataReferrers } from './deleted-data-referrers'
import { readDiffPolicy } from './diff-policy'
import { ENGINE_MANAGED_TAGS } from './diff.constants'
import { groupChanges } from './group'
import { markIdentityCollisions } from './identity-collisions'
import { instanceTagOf } from './instance-tag'
import { matchChild } from './match-child'
import { collectUuids, indexByMatchKey } from './match-key'
import {
	findMovedInAdded,
	linkMoveDependencies,
	movableSourceUuids,
	replaceAdded,
	withoutMovedOut,
	withTreeParents,
} from './moved'
import { nameMatchOf } from './name-match-of'
import { editedAttributesOf } from './not-permitted'
import { pairByKeyOnLineageMiss } from './pair-by-key'
import { createPairingMemo } from './pairing-memo'
import { opaqueWrappersOf, walkedChildrenOf } from './private-wrapper-walk'
import { diffPrivateWrappers, readOwnerTypes } from './private-wrappers'
import { isOwnEntry, isOwnWrapper, ownEntriesIn } from './project-file-entries'
import { projectOwnedAttributes } from './project-owned-attributes'
import {
	indexRedirectedSourceUuids,
	placeholderLineageOf,
	referenceIdentity,
	readRepeatedLNodeIdsOfWalk,
	referenceNameIdentity,
} from './reference-match'
import { unresolvedRetargets } from './reference-retargets'
import { classifyUnmatched, classifyUnpairedReference } from './removal-base'
import { namesRemovedTarget, readRemovedTargets } from './removed-targets'
import { readTargetLineages } from './target-lineages'
import { attributeVerdictsOf } from './three-way'
import { createTypeComparison, typeChangesOf } from './type-change'
import { compareText, readValueOwnership, threeWayText } from './value-ownership'
import { visibleAttributes } from './visible-attributes'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { KEEP_ON_ORPHAN_REFS } from '@/v2019C1/constants/reference-pairs'
import { numberRenames } from '@/v2019C1/extensions/lifecycle/constraints/number-renames'
import { leaveOutUndeclaredNodes } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope'
import { readTemplateBlocks } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs'
import { DISPOSABLE_REFERENCE_TAGS } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { ReportMapping } from '../mapping/mapping.types'
import type { DiffPolicy } from './diff-policy.types'
import type {
	AddedChild,
	AttributeChange,
	AttributeComparison,
	DecisionGroup,
	ElementReason,
	DecisionRequiredReason,
	DiffNode,
	DiffReads,
	DiffReport,
	DiffSummary,
	InstanceDiff,
	LeftoverRefPolicy,
	MultiInstanceSibling,
	RenamedNode,
	ReportInstance,
	SourceRefIdentities,
	RemovedDecisionOfParams,
	TextChange,
	WithStaysDeletedParams,
} from './diff.types'
import type { PinnedMatches } from './match-child.types'
import type { NotPermittedEdit } from './not-permitted.types'
import type { NameMatching } from './pair-by-key.types'
import type { PlaceholderLineages } from './placeholder-lineages.types'
import type { ProjectFileUuid } from './project-file-entries.types'
import type { ProjectOwnedAttributes } from './project-owned-attributes.types'
import type { RedirectedSourceUuids, RepeatedLNodeIds } from './reference-match.types'
import type { RemovalBase } from './removal-base.types'
import type { RemovedTargets } from './removed-targets.types'
import type { TargetLineages } from './target-lineages.types'
import type { TypeComparison } from './type-change.types'
import type { ValueOwnership } from './value-ownership.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { BoundLogicalNodeTypes } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { TemplateBlocks } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * Engine diff: compares an (updated) template subtree against the
 * existing instance, matched by `templateUuid` (= the source element's `uuid`),
 * and produces a structured `DiffReport`. This is the read-only "project then
 * diff" report — the same-space comparison the apply/reconcile step consumes.
 *
 * Classification (fast vs full): a missing instance = first-time instantiate =
 * fast (headless); an existing instance with any change = full (needs decisions).
 * Deliberately scoped: one subtree, matched by `templateUuid`, no reference
 * reconciliation or multi-instance disambiguation.
 */
export async function diff(params: {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	sourceRootRef: AnyRefOrRecord
	/** Omit (or pass a ref that resolves to nothing) for a first-time instantiate. */
	instanceRootRef?: AnyRefOrRecord
	/**
	 * Keep leftover instance reference children as `unchanged` instead of `removed`. Set when
	 * diffing a SHARED/catalog satellite (`AllocationRole`/`FunctionCategory`/...): its extra refs
	 * belong to OTHER primaries/instances, so a scoped single-primary update must never flag them
	 * removed (the coupling invariant: catalog satellites persist when merely un-referenced).
	 */
	keepLeftoverRefs?: boolean
	/**
	 * Provenance override for the kept-leftover case: decides, per leftover reference child, whether
	 * it is a GENUINE removal (its target is in the source's own scope and the source no longer
	 * references it) rather than another primary's link. Returns `'removed'` to override the keep.
	 * Only consulted when the ref would otherwise be kept.
	 */
	leftoverRefPolicy?: LeftoverRefPolicy
	/**
	 * Treat every REFERENCE child (link element) as `added` instead of matching it to an existing
	 * instance ref by template lineage. Set for a satellite folded on the INSTANTIATE scenario: a
	 * fresh instantiation always creates its OWN per-instance refs (e.g. one `FunctionCatRef` per new
	 * SubFunction), so a ref that lineage-matches a PRIOR instance's ref is still a genuine addition.
	 * The container itself still matches (merge into it); only its ref children are forced added, and
	 * the prior instance's refs are kept as unchanged context (with `keepLeftoverRefs`).
	 */
	refsAlwaysAdded?: boolean
	/** How instance elements match source. `templateUuid` (default) or `uuid` (fork). */
	matchKey?: MatchKey
	/** The reads the diffs of one update share (several instances of one report): see `DiffReads`. */
	reads?: DiffReads
	/** The guard's reads of the lifecycle call (absent: one set for this diff). */
	guard?: GuardReads
	/**
	 * The instance root is an element of the PROJECT that the source root is mapped onto (a shared
	 * element such as an `AllocationRole`), not an instance of it: its own attributes belong to the
	 * project and are not compared. Only what the source contributes below it is diffed: a named
	 * container lands on the project's container of the same name (whose attributes are the
	 * project's too), and what the element holds besides is neither a removal nor an addition.
	 */
	instanceRootIsProjectOwned?: boolean
	/**
	 * A FIRST placement onto an element the project already holds: nothing it holds is rewritten,
	 * whoever created it — the attributes of every container below it are left uncompared too.
	 */
	contributeOnly?: boolean
	/**
	 * On a contribution: below a container of these tags the project already holds (one the contribution lands on), only
	 * the children of the tags listed are contributed; the rest is the container's own (a subnetwork's settings).
	 */
	contributedChildren?: ReadonlyMap<string, ReadonlySet<string>>
	/**
	 * On a contribution: below an element of these tags the project holds, the children of the tags listed have their
	 * text compared, their attributes still the project's (an address value of a held connection, `projectValue`).
	 */
	rewrittenTexts?: ReadonlyMap<string, ReadonlySet<string>>
	/**
	 * Source elements mapped onto elements the project already holds: a reference of the instance to
	 * such a project element is the template's reference to the source element.
	 */
	redirectMappings?: readonly RedirectMapping[]
	/** `redirectMappings` indexed already (`indexRedirectedSourceUuids`), by a caller diffing several times with them: not read again. */
	redirectedSourceUuids?: RedirectedSourceUuids
	/**
	 * Source elements below the root whose counterpart is decided elsewhere (a structural level lands
	 * where its placement mapping says): matched to that element, or new, whatever the instance holds.
	 */
	pinnedMatches?: PinnedMatches
	/**
	 * Reference children of the instance root's subtree that belong to ANOTHER instance of the same
	 * template (a shared element holds one reference per instance): never matched to a source child.
	 */
	foreignInstanceIds?: ReadonlySet<string>
	/**
	 * Child tags to treat as BOUNDARIES: their subtrees are excluded from the diff because another
	 * report covers them (e.g. the topology frame report delegates Application/Function to the fn/app
	 * per-primary reports).
	 */
	omit?: readonly string[]
	/**
	 * What tells an element the source dropped (`removed`) from one the project added (`target-only`): see
	 * {@link classifyUnmatched}. Default: the lineage the element carries.
	 */
	removalBase?: RemovalBase
	/** Whose names a matched element keeps: see `visibleAttributes`. Default: the project's. */
	namesFollow?: NamesFollow
	/**
	 * The source elements the instance's selection of functional variants leaves out (record ids): one matching
	 * nothing in the instance is neither listed nor written, at any depth; one the instance holds is compared as any.
	 */
	notSelected?: ReadonlySet<string>
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. Default none. */
	placeholderLineages?: PlaceholderLineages
	/**
	 * What the consumer's resolution tells the diff, read once: see {@link DiffPolicy}. A report states it; only an
	 * engine test leaves it out (default: `readDiffPolicy` of no resolution).
	 */
	diffPolicy?: DiffPolicy
	/** The source is the project itself (a copy): a uuid both name is one element, never a reference this walk wrote. */
	sourceIsProject?: boolean
	/**
	 * An update of an IED the project holds: the IED's `MinRequestedSCDFile` entry for the project's own file is the
	 * project's, on either side never listed (see `ProjectFileUuid`). Default: every entry compared as any element.
	 */
	projectFileUuid?: ProjectFileUuid
	/**
	 * The instance root is the source root's counterpart by decision (an update started from the IED the consumer names):
	 * the walk starts from the pair as given, and an instance element carrying no lineage (the project made it) never
	 * pairs by key. Default: false.
	 */
	pinnedRoot?: boolean
	/**
	 * An update of an application, a function or a substation from a newer template: what the template adds is paired with
	 * the project's own element of the same name, as the consumer chose: see {@link NameMatching}. Default: none.
	 */
	nameMatching?: NameMatching
}): Promise<InstanceDiff> {
	const { sourceQuery, targetQuery, sourceRootRef, instanceRootRef, keepLeftoverRefs } = params
	const leftoverRefPolicy = params.leftoverRefPolicy
	const refsAlwaysAdded = params.refsAlwaysAdded ?? false
	const matchKey = params.matchKey ?? 'templateUuid'
	const removalBase = params.removalBase ?? { kind: 'lineage' }
	const namesFollow = params.namesFollow ?? 'project'
	const omit = params.omit

	const sourceTree = await sourceQuery.any.getTree(sourceRootRef)
	if (!sourceTree) {
		throwDialecteError('ELEMENT_NOT_FOUND', { detail: 'diff: source subtree not found' })
	}
	// a terminal naming a node no file of the template holds would name nothing in the project: never added, told of
	const { notSelected, referencesNotPlaced } = leaveOutUndeclaredNodes({
		tree: sourceTree,
		notSelected: params.notSelected,
		omit,
	})
	const notPlaced = referencesNotPlaced.length > 0 ? { referencesNotPlaced } : {}

	const instanceTree = instanceRootRef ? await targetQuery.any.getTree(instanceRootRef) : undefined

	// no instance yet -> first-time instantiate: the whole template is added (fast)
	if (!instanceTree) {
		const root = addedNode({ node: sourceTree, omit, notSelected })
		return { root, groups: groupChanges(root), summary: summarize(root), ...notPlaced }
	}

	const index = new Map<string, AnyTreeRecord>()
	await indexByMatchKey(targetQuery, { node: instanceTree, index, matchKey })

	const sourceUuids = new Set<string>()
	await collectUuids(sourceQuery, { node: sourceTree, out: sourceUuids })
	// the types of the wrappers the newer version's own subtree holds, read once
	const ownerTypes = await readOwnerTypes({ sourceQuery, tree: sourceTree })

	const redirected =
		params.redirectedSourceUuids ??
		(await indexRedirectedSourceUuids(targetQuery, params.redirectMappings))
	// in an IED given the version it was placed from, the pairing of the three versions decides, the project-side key
	// pass off; else what the template names by uuids the instance's lineages do not know is paired by key before the walk
	const basePairing = removalBase.kind === 'template-base' ? removalBase.pairing : undefined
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
	const targetLineages = await readTargetLineages(targetQuery, {
		nodes: [instanceTree],
		matchKey,
		referrerTags: DISPOSABLE_REFERENCE_TAGS,
	})
	// the behaviour variables repeating their own logical node, judged once on each side
	const repeatedLNodeIds = await readRepeatedLNodeIdsOfWalk({
		source: { query: sourceQuery, nodes: [sourceTree] },
		target: { query: targetQuery, nodes: [instanceTree] },
	})

	const diffPolicy = params.diffPolicy ?? readDiffPolicy({})
	// the elements this update removes, read once from the trees: what a reference of the project may name and go with
	const removedTargets = await readRemovedTargets({
		sourceQuery,
		targetQuery: targetQuery,
		sourceTree,
		instanceTree,
		sourceUuids,
		matchKey,
		removalBase,
		targetLineages,
		keepsSupervision: keepsSupervision({ supervision: diffPolicy.supervision, removalBase }),
		pairedInstanceIds: new Set([...byKey.matches.keys(), ...byKey.matches.values()]),
	})
	// the types read on each side, once for the whole diff (the walk and the deleted data alike)
	const typeComparison = createTypeComparison()
	// what the project keeps of the template's values: the values it may set, read once from the template's types
	const valueOwnership = await readValueOwnership(sourceQuery, {
		sourceTree,
		instanceTree,
		matchKey,
		takeOver: diffPolicy.takeOver,
		notPermitted: diffPolicy.notPermitted,
		keep: diffPolicy.keep,
		basePairing,
		namesFollow,
		matches: byKey.matches,
		keepsSupervision: keepsSupervision({ supervision: diffPolicy.supervision, removalBase }),
		targetQuery,
		typeComparison,
	})
	// a fork of the file itself: the re-target scope the update holds, read once at its entry
	const retargetUuids = 'holds' in removalBase ? removalBase.holds : undefined
	const walked = await diffMatched({
		sourceQuery,
		targetQuery,
		sourceNode: sourceTree,
		instanceNode: instanceTree,
		index,
		sourceUuids,
		keepLeftoverRefs: keepLeftoverRefs ?? false,
		leftoverRefPolicy,
		refsAlwaysAdded,
		matchKey,
		targetLineages,
		removedTargets,
		repeatedLNodeIds,
		removalBase,
		ownerTypes,
		namesFollow,
		retargetUuids,
		omit,
		skipOwnAttributes: params.instanceRootIsProjectOwned ?? false,
		withinProjectOwned: params.instanceRootIsProjectOwned ?? false,
		contributeOnly: params.contributeOnly ?? false,
		contributedChildren: params.contributedChildren,
		rewrittenTexts: params.rewrittenTexts,
		redirectedSourceUuids,
		templateBlocks,
		pinnedMatches: new Map([
			...byKey.pinnedMatches,
			...(basePairing?.pinned ?? []),
			...(params.pinnedMatches ?? []),
		]),
		keyPairings: new Map(
			[...byKey.keys].filter(([sourceId]) => !params.pinnedMatches?.has(sourceId)),
		),
		keyTwins: byKey.twins,
		foreignInstanceIds: params.foreignInstanceIds,
		// what the project deleted and the newer version left as the base had it is neither listed nor written
		notSelected: withStaysDeleted({ notSelected, basePairing, valueOwnership }),
		typeComparison,
		diffPolicy,
		valueOwnership,
		placeholderLineages: params.placeholderLineages ?? new Set(),
		sourceIsProject: params.sourceIsProject ?? false,
		projectFileUuid: params.projectFileUuid,
	})
	// a move's old parent named as the walk sees it, not the wrapper it was held in; what moved out of a removal, or out
	// of an element listed as the project's own, is not also listed there
	const root = withoutMovedOut({ root: withTreeParents({ root: walked, instanceTree }) })
	// a rename of the instance itself is numbered among its siblings, as the apply numbers it
	if (instanceTree.parent) {
		await numberRenamedNodes({
			targetQuery,
			parentRef: toRef(instanceTree.parent) as Scl.Ref<Scl.ElementsOf>,
			renamed: [{ node: root, child: instanceTree }],
		})
	}
	// a reference naming data the update deletes waits for a decision of its own, the deletion waiting for it
	const referrers = await findDeletedDataReferrers(targetQuery, {
		sourceQuery,
		sourceTree,
		instanceTree,
		sourceUuids,
		movable: movableSourceUuids({ sourceTree, omit, notSelected }),
		matchKey,
		removalBase,
		typeComparison,
		keyPairings: byKey,
		pinnedRoot: params.pinnedRoot ?? false,
		reads: params.reads,
		guard: params.guard,
		listsUnraised: true,
	})
	const grouped = groupDeletedDataReferrers({ root, scopePrefix: instanceTree.id, referrers })
	// a move into an added parent waits for it, a removal of what a moved element sits in waits for the move
	const groups = linkMoveDependencies({ groups: grouped.groups, instanceTree })
	const findings = valueOwnership.supervision.findings
	return {
		root:
			findings.length > 0 ? { ...grouped.root, supervisionFindings: [...findings] } : grouped.root,
		groups,
		summary: summarize(grouped.root, ...grouped.items),
		keyPairings: byKey,
		...notPlaced,
	}
}

async function diffMatched(params: {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
	index: Map<string, AnyTreeRecord>
	sourceUuids: ReadonlySet<string>
	keepLeftoverRefs: boolean
	leftoverRefPolicy?: LeftoverRefPolicy
	refsAlwaysAdded?: boolean
	matchKey: MatchKey
	/** The lineage of what the instance's references name, read once for the diff. */
	targetLineages: TargetLineages
	/** The uuids of the project's elements this update removes, read once for the diff. */
	removedTargets: RemovedTargets
	/** The behaviour variables repeating their own logical node, judged once for the diff. */
	repeatedLNodeIds: RepeatedLNodeIds
	removalBase: RemovalBase
	/** The `type`s of the wrappers the newer version's IED holds, read once for the diff. */
	ownerTypes: ReadonlySet<string>
	namesFollow: NamesFollow
	/** In a fork of the file itself: the uuids a reference may be re-targeted onto (`RemovalBase`'s `holds`). */
	retargetUuids?: ReadonlySet<string>
	omit?: readonly string[]
	/** Leave this node's own attributes uncompared. */
	skipOwnAttributes?: boolean
	/** The node sits in an element of the project a source element is mapped onto. */
	withinProjectOwned?: boolean
	/** First placement: no container of the subtree has its attributes compared. */
	contributeOnly?: boolean
	/** On a contribution, the children of a held container it brings: see `diff`. */
	contributedChildren?: ReadonlyMap<string, ReadonlySet<string>>
	/** On a contribution, the children of a held element whose text is compared: see `diff`. */
	rewrittenTexts?: ReadonlyMap<string, ReadonlySet<string>>
	/** The node's text is compared though its attributes are not: one of `rewrittenTexts`. */
	rewritesText?: boolean
	redirectedSourceUuids?: RedirectedSourceUuids
	/** The template's control blocks by uuid: see `readTemplateBlocks`. */
	templateBlocks: TemplateBlocks
	pinnedMatches?: PinnedMatches
	/** The key each source element the key pass pinned was paired on, by its record id. */
	keyPairings?: ReadonlyMap<string, string>
	/** The source elements the key pass paired among siblings of one key, in order: see `KeyPairings.twins`. */
	keyTwins?: ReadonlySet<string>
	foreignInstanceIds?: ReadonlySet<string>
	notSelected?: ReadonlySet<string>
	/** The types read on each side so far: one run for the whole diff. */
	typeComparison: TypeComparison
	diffPolicy: DiffPolicy
	/** What the project keeps of the template's values: see `compareText`. */
	valueOwnership: ValueOwnership
	placeholderLineages: PlaceholderLineages
	sourceIsProject: boolean
	/** The project's own file, whose entries are the project's: see `diff`. */
	projectFileUuid?: ProjectFileUuid
}): Promise<DiffNode> {
	const {
		sourceQuery,
		targetQuery,
		sourceNode,
		instanceNode,
		index,
		sourceUuids,
		keepLeftoverRefs,
		matchKey,
	} = params
	const { removalBase, ownerTypes, namesFollow } = params
	const leftoverRefPolicy = params.leftoverRefPolicy
	const refsAlwaysAdded = params.refsAlwaysAdded ?? false
	const omit = params.omit
	const withinProjectOwned = params.withinProjectOwned ?? false
	const contributeOnly = params.contributeOnly ?? false
	const {
		changes: attributeChanges,
		typeChanges,
		kept,
		takenOver: settingsTakenOver,
		unresolvedRetargets: retargetUnresolved,
	} = params.skipOwnAttributes
		? { changes: [], typeChanges: [], kept: [] }
		: await computeAttributeChanges({
				sourceQuery,
				targetQuery,
				sourceNode,
				instanceNode,
				namesFollow,
				retargetUuids: params.retargetUuids,
				redirected: params.redirectedSourceUuids,
				typeComparison: params.typeComparison,
				boundLogicalNodeTypes: params.diffPolicy.boundLogicalNodeTypes,
				valueOwnership: params.valueOwnership,
			})
	// a text the template changed is a change of the element, as an attribute is; so is the vendor data one of its
	// wrappers holds as text
	const { textChange, ...textOwnership } = params.skipOwnAttributes
		? rewrittenTextChange({ sourceNode, instanceNode, rewritesText: params.rewritesText })
		: compareText({ sourceNode, instanceNode, ownership: params.valueOwnership })
	const children: DiffNode[] = params.skipOwnAttributes
		? []
		: await diffPrivateWrappers(sourceQuery, {
				targetQuery,
				sourceNode,
				instanceNode,
				removalBase,
				ownerTypes,
			})
	const matchedInstanceIds = new Set<string>()
	// what is read of the instance's children while its source children are paired, read once
	const pairingMemo = createPairingMemo()
	// the matched children the source renames, numbered below once every rename is known
	const renamed: RenamedNode[] = []
	// the children the source adds, compared below with what the instance holds
	const added: AddedChild[] = []
	// the tags of the source children no child of the instance pairs with: the slots the template re-targeted
	const unpairedSourceTags = new Set<string>()

	// source children: matched -> recurse; unmatched -> added subtree
	for (const sourceChild of walkedChildrenOf({ node: sourceNode })) {
		// a boundary tag is covered by another report - exclude its subtree
		if (omit?.includes(sourceChild.tagName)) continue
		// the entry for the project's own file is the project's: the newer version's is never compared
		if (await isOwnEntry({ node: sourceChild, projectFileUuid: params.projectFileUuid })) continue
		// below a container the project holds, a contribution brings only the children it is told to
		if (
			contributeOnly &&
			!contributesChild({
				parentTag: sourceNode.tagName,
				childTag: sourceChild.tagName,
				contributedChildren: params.contributedChildren,
			})
		)
			continue
		// what the caller left out is neither listed nor written, a container the project holds included
		if (contributeOnly && params.notSelected?.has(sourceChild.id)) continue
		const match = await matchChild(sourceQuery, {
			targetQuery,
			sourceChild,
			instanceParent: instanceNode,
			index,
			matchedInstanceIds,
			matchKey,
			targetLineages: params.targetLineages,
			repeatedLNodeIds: params.repeatedLNodeIds,
			refsAlwaysAdded,
			redirectedSourceUuids: params.redirectedSourceUuids,
			matchContainersByName: withinProjectOwned,
			pinnedMatches: params.pinnedMatches,
			keyPairings: params.keyPairings,
			foreignInstanceIds: params.foreignInstanceIds,
			placeholderLineages: params.placeholderLineages,
			sourceIsProject: params.sourceIsProject,
			pairingMemo,
		})
		if (!match) unpairedSourceTags.add(sourceChild.tagName)
		if (match) {
			const matched = match.record
			matchedInstanceIds.add(matched.id)
			// a container found by its name is the project's own; on a first placement none is rewritten
			const skipChildAttributes =
				withinProjectOwned &&
				!DISPOSABLE_REFERENCE_TAGS.has(sourceChild.tagName) &&
				(contributeOnly ||
					!(await carriesLineageOf({
						sourceQuery,
						targetQuery,
						sourceNode: sourceChild,
						instanceNode: matched,
						matchKey,
					})))
			const matchedNode = await diffMatched({
				sourceQuery,
				targetQuery,
				sourceNode: sourceChild,
				instanceNode: matched,
				index,
				sourceUuids,
				keepLeftoverRefs,
				leftoverRefPolicy,
				refsAlwaysAdded,
				matchKey,
				targetLineages: params.targetLineages,
				removedTargets: params.removedTargets,
				repeatedLNodeIds: params.repeatedLNodeIds,
				removalBase,
				ownerTypes,
				namesFollow,
				retargetUuids: params.retargetUuids,
				omit,
				redirectedSourceUuids: params.redirectedSourceUuids,
				templateBlocks: params.templateBlocks,
				pinnedMatches: params.pinnedMatches,
				keyPairings: params.keyPairings,
				keyTwins: params.keyTwins,
				foreignInstanceIds: params.foreignInstanceIds,
				skipOwnAttributes: skipChildAttributes,
				withinProjectOwned,
				contributeOnly,
				contributedChildren: params.contributedChildren,
				rewrittenTexts: params.rewrittenTexts,
				// a value of the project the newer version gives otherwise is compared when the caller asks
				rewritesText:
					contributeOnly &&
					params.rewrittenTexts?.get(sourceNode.tagName)?.has(sourceChild.tagName) === true,
				notSelected: params.notSelected,
				typeComparison: params.typeComparison,
				diffPolicy: params.diffPolicy,
				valueOwnership: params.valueOwnership,
				placeholderLineages: params.placeholderLineages,
				sourceIsProject: params.sourceIsProject,
				projectFileUuid: params.projectFileUuid,
			})
			// paired with an element under another parent: the source moved it there, one change
			// (the children the walk sees through transparent wrappers: a child inside a wrapper is in place)
			if (matched.parent && !instanceNode.tree.some((child) => child.id === matched.id)) {
				matchedNode.change = 'moved'
				matchedNode.movedFrom = toRef(matched.parent)
				matchedNode.movedTo = toRef(instanceNode)
			}
			if (match.pairedByName) matchedNode.pairedByName = match.pairedByName
			if (match.pairedByKey !== undefined) matchedNode.pairedByKey = match.pairedByKey
			if (match.pairedAmongTwins || params.keyTwins?.has(sourceChild.id))
				matchedNode.pairedAmongTwins = true
			children.push(matchedNode)
			renamed.push({ node: matchedNode, child: matched })
		} else if (!params.notSelected?.has(sourceChild.id)) {
			// entries for the project's own file only, where the IED holds none: nothing of them is added
			if (await isOwnWrapper({ node: sourceChild, projectFileUuid: params.projectFileUuid }))
				continue
			const ownEntries = await ownEntriesIn({
				node: sourceChild,
				projectFileUuid: params.projectFileUuid,
			})
			let node = addedNode({
				node: sourceChild,
				omit,
				notSelected:
					ownEntries.length > 0
						? new Set([...(params.notSelected ?? []), ...ownEntries])
						: params.notSelected,
			})
			// the project deleted it and the newer version changed it: the project's deletion is not the user's to lose
			node = deletedNodeOf({ node, sourceId: sourceChild.id, params })
			// what the added subtree holds that the instance holds elsewhere moves into it, never cloned a second time
			for (const moved of findMovedInAdded({
				node: sourceChild,
				index,
				omit,
				notSelected: params.notSelected,
			})) {
				const movedNode = await diffMatched({
					...params,
					sourceNode: moved.source,
					instanceNode: moved.instance,
					skipOwnAttributes: false,
				})
				movedNode.change = 'moved'
				if (moved.instance.parent) movedNode.movedFrom = toRef(moved.instance.parent)
				movedNode.movedTo = toRef(moved.sourceParent)
				node = replaceAdded({ node, sourceId: moved.source.id, moved: movedNode })
			}
			children.push(node)
			added.push({ node, source: sourceChild })
		}
	}

	// instance children with no surviving source match:
	//  - an identified element whose lineage the source no longer holds -> removed when the source
	//    dropped it, target-only when it is the project's own (`classifyUnmatched`);
	//  - a uuid-less REFERENCE (link) element with no matching source child (e.g. a
	//    dropped AllocationRoleRef) -> removed; an IED's data-flow reference (FCDA, ...) -> target-only
	//    (`classifyUnpairedReference`);
	//  - a non-ref element with NO templateUuid = author-added after instantiation
	//    -> target-only (preserved by default; removed only on explicit accept).
	//
	// MULTI-INSTANCE: a template that references a target ONCE may, in the project, be referenced by
	// SEVERAL instances of that target (e.g. a shared AllocationRole gains one FunctionRef per
	// instantiated Function). The source has a single such ref (matched to one instance ref); the
	// sibling instance refs are NOT removals but other instances' links. Keep them when their
	// identity matches a template ref of the same tag, OR unconditionally for a SHARED satellite
	// (`keepLeftoverRefs`) whose extra refs belong to other primaries and cannot be resolved back to
	// this template (mismatched `templateUuid` + de-duped names).
	const sourceRefIdentities = await collectSourceRefIdentities({
		sourceQuery,
		sourceNode,
		byName: params.placeholderLineages.size > 0,
		repeatedLNodeIds: params.repeatedLNodeIds,
	})
	// what the device says of the project's entries the newer version drops (a version of the IED given, the pairing tells)
	const entryRule =
		sourceNode.tagName === 'DataSet'
			? readEntryRule({
					policy: params.valueOwnership.policy,
					dataSet: sourceNode,
					unmatchedEntries: countKeptEntries({
						dataSet: instanceNode,
						matchedInstanceIds,
						removalBase: removalBase,
					}),
				})
			: undefined
	for (const instanceChild of walkedChildrenOf({ node: instanceNode })) {
		if (
			matchedInstanceIds.has(instanceChild.id) ||
			params.foreignInstanceIds?.has(instanceChild.id)
		)
			continue
		// a boundary tag is covered by another report - never flag it here
		if (omit?.includes(instanceChild.tagName)) continue
		// the entry for the project's own file is the project's: never listed
		if (await isOwnEntry({ node: instanceChild, projectFileUuid: params.projectFileUuid })) continue
		const lineage = readAttribute({ record: instanceChild, name: matchKey, defaults: 'none' })
		const isEntry = entryOfDataSet({ child: instanceChild, dataSet: sourceNode })
		// the device's supervision limits: a logical node the project made that they do not admit goes, whatever the
		// decisions; the last one of a category they keep stays the project's
		const refusal = params.valueOwnership.supervision.refused.get(instanceChild.id)
		if (refusal) {
			children.push({ ...removedNode(instanceChild), reason: refusal, forced: true })
			continue
		}
		if (params.valueOwnership.supervision.keptLast.has(instanceChild.id)) {
			pushInstanceOnly({
				node: instanceChild,
				out: children,
				policy: params.diffPolicy,
				mayBeTemplates: false,
				reason: 'supervision',
			})
			continue
		}
		// a data set the device fixes is the newer version's: an entry it no longer holds goes
		if (isEntry && entryRule) {
			children.push({ ...removedNode(instanceChild), reason: entryRule, forced: true })
			continue
		}
		const entryReason = isEntry
			? ({ reason: 'data-set-modifiable' } as const)
			: params.valueOwnership.policy.keepsSupervision && isSupervisionLn(instanceChild)
				? ({ reason: 'supervision' } as const)
				: {}
		// a value of a setting group where the base and the newer version give every group one: compared with that
		const groupText = params.valueOwnership.threeWay.groups.get(instanceChild.id)
		if (groupText) {
			if (groupText.outcome === 'none') continue
			const compared = threeWayText({
				textChange: { before: groupText.mine, after: groupText.theirs },
				item: groupText,
				ownership: params.valueOwnership,
				instanceId: instanceChild.id,
			})
			children.push({
				change: compared.textChange ? 'modified' : 'unchanged',
				tagName: instanceChild.tagName,
				instanceRef: toRef(instanceChild),
				children: [],
				...compared,
			})
			continue
		}
		// a setting the newer version dropped to its default, equal to what the base held: the project's stays, listed
		// when it differs from the default
		const heldAtDefault =
			removalBase.kind === 'template-base'
				? removalBase.pairing?.holderDefaults.get(instanceChild.id)
				: undefined
		if (heldAtDefault) {
			if (heldAtDefault.before !== heldAtDefault.after)
				children.push({
					change: 'unchanged',
					tagName: instanceChild.tagName,
					instanceRef: toRef(instanceChild),
					children: [],
					keptTextChange: { ...heldAtDefault, reason: 'project-change' },
				})
			continue
		}
		// given the version the IED was placed from, an element the newer version dropped is told by the pairing, whether
		// or not the project's element carries a lineage
		const droppedByBase =
			removalBase.kind === 'template-base' &&
			!lineage &&
			classifyUnmatched({
				tagName: instanceChild.tagName,
				lineage,
				inSource: false,
				removalBase,
				instanceId: instanceChild.id,
			}) === 'removed'
		if (droppedByBase) {
			children.push(
				removedNode(instanceChild, removedDecisionOf({ removalBase, node: instanceChild })),
			)
			continue
		}
		if (lineage) {
			// in a project-owned element, an identified child the source does not know is another
			// template's or the project's: not this template's to remove
			if (withinProjectOwned) continue
			const unmatched = classifyUnmatched({
				tagName: instanceChild.tagName,
				lineage,
				inSource: sourceUuids.has(lineage),
				removalBase,
				instanceId: instanceChild.id,
				keepsOwn: params.valueOwnership.policy.keepsSupervision && isSupervisionLn(instanceChild),
			})
			if (unmatched === 'removed')
				children.push(
					removedNode(instanceChild, removedDecisionOf({ removalBase, node: instanceChild })),
				)
			else if (unmatched === 'target-only') {
				// it carries a lineage: the consumer's tags hide it only when the previous revision proves it is not the
				// template's — else it may be the template's own the newer revision dropped (a level of the unit, a fork
				// given no previous revision), listed so that its removal stays the consumer's to accept
				pushInstanceOnly({
					node: instanceChild,
					out: children,
					policy: params.diffPolicy,
					mayBeTemplates: removalBase.kind !== 'revision',
					...entryReason,
				})
			}
			continue
		}
		if (
			DISPOSABLE_REFERENCE_TAGS.has(instanceChild.tagName) &&
			!KEEP_ON_ORPHAN_REFS.has(instanceChild.tagName)
		) {
			const sibling = keepLeftoverRefs
				? { sibling: true }
				: await readMultiInstanceSibling({
						targetQuery,
						instanceChild,
						sourceRefIdentities,
						matchKey,
						targetLineages: params.targetLineages,
						repeatedLNodeIds: params.repeatedLNodeIds,
						placeholderLineages: params.placeholderLineages,
					})
			const keep = sibling.sibling
			// Provenance override: a kept leftover ref is still a GENUINE removal when the policy says
			// its target is in the source's own scope AND the source no longer references it.
			const genuinelyRemoved =
				keep && leftoverRefPolicy ? (await leftoverRefPolicy(instanceChild)) === 'removed' : false
			if (keep && !genuinelyRemoved) {
				const kept = unchangedRefNode(instanceChild)
				if (sibling.pairedByName) kept.pairedByName = sibling.pairedByName
				children.push(kept)
			} else if (
				classifyUnpairedReference({
					tagName: instanceChild.tagName,
					removalBase,
					slotReplaced: unpairedSourceTags.has(instanceChild.tagName),
					namesRemoved:
						genuinelyRemoved ||
						namesRemovedTarget({ node: instanceChild, removedTargets: params.removedTargets }),
				}) === 'removed'
			) {
				children.push(removedNode(instanceChild))
			} else {
				// nothing tells one the template dropped from one the project added: listed whatever the consumer's tags
				pushInstanceOnly({
					node: instanceChild,
					out: children,
					policy: params.diffPolicy,
					mayBeTemplates: true,
					...entryReason,
				})
			}
			continue
		}
		// what a project-owned element holds besides is the project's: not an author addition to an instance
		if (withinProjectOwned) continue
		// data the type the template gives its logical node no longer holds goes with the type change
		if (params.valueOwnership.lostData.has(instanceChild.id)) {
			children.push(removedNode(instanceChild))
			continue
		}
		pushInstanceOnly({
			node: instanceChild,
			out: children,
			policy: params.diffPolicy,
			mayBeTemplates: false,
			...entryReason,
		})
	}

	await numberRenamedNodes({
		targetQuery,
		parentRef: toRef(instanceNode) as Scl.Ref<Scl.ElementsOf>,
		renamed,
	})
	// an addition colliding with a child of the instance on a key nothing can change is listed: it cannot be written
	await markIdentityCollisions(sourceQuery, {
		targetQuery,
		parentRef: toRef(instanceNode) as Scl.Ref<Scl.ElementsOf>,
		added,
	})

	// the entries of a data set in another order than the template's: a change of the data set
	const dataSetChange = params.skipOwnAttributes
		? {}
		: await readDataSetChange(targetQuery, {
				sourceNode,
				instanceNode,
				children,
				matchKey,
				redirectedSourceUuids: params.redirectedSourceUuids ?? new Map(),
				templateBlocks: params.templateBlocks,
			})
	const modified =
		attributeChanges.length > 0 ||
		typeChanges.length > 0 ||
		textChange ||
		dataSetChange.orderChange !== undefined
	return {
		change: modified ? 'modified' : 'unchanged',
		tagName: instanceTagOf(sourceNode.tagName),
		sourceRef: toRef(sourceNode),
		instanceRef: toRef(instanceNode),
		attributeChanges: attributeChanges.length > 0 ? attributeChanges : undefined,
		...(typeChanges.length > 0 ? { typeChanges } : {}),
		...(textChange ? { textChange } : {}),
		...(textChange && params.rewritesText ? { projectValue: true as const } : {}),
		...textOwnership,
		...(settingsTakenOver ? { takenOver: true as const } : {}),
		keptAttributeChanges: kept.length > 0 ? kept : undefined,
		...(retargetUnresolved ? { retargetUnresolved } : {}),
		...dataSetChange,
		children,
	}
}

/** The text of a value of the project the newer version gives otherwise, compared when `rewritesText`. */
function rewrittenTextChange(params: {
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
	rewritesText: boolean | undefined
}): { textChange?: TextChange } {
	const { sourceNode, instanceNode } = params
	if (!params.rewritesText || sourceNode.value === instanceNode.value) return {}
	return { textChange: { before: instanceNode.value, after: sourceNode.value } }
}

function addedNode(params: {
	node: AnyTreeRecord
	omit: readonly string[] | undefined
	notSelected: ReadonlySet<string> | undefined
}): DiffNode {
	const { node, omit, notSelected } = params
	// a vendor's XML held in an SCL Private is one change, not a node per element
	const wrappers: DiffNode[] = [...opaqueWrappersOf({ node }).values()].map((wrapper) => ({
		change: 'added',
		tagName: wrapper.tagName,
		sourceRef: wrapper as DiffNode['sourceRef'],
		children: [],
	}))
	const children: DiffNode[] = [
		...walkedChildrenOf({ node })
			.filter((child) => !omit?.includes(child.tagName) && !notSelected?.has(child.id))
			.map((child) => addedNode({ node: child, omit, notSelected })),
		...wrappers,
	]
	// the report speaks of what the project will hold: a template-only element as what it becomes
	return {
		change: 'added',
		tagName: instanceTagOf(node.tagName),
		sourceRef: toRef(node),
		children,
	}
}

function removedNode(node: AnyTreeRecord, requiresDecision?: DecisionRequiredReason): DiffNode {
	const children: DiffNode[] = node.tree.map((child) => removedNode(child))
	return {
		change: 'removed',
		tagName: node.tagName,
		instanceRef: toRef(node),
		children,
		...(requiresDecision ? { requiresDecision } : {}),
	}
}

/** What an element the newer version dropped waits for: a decision when the project changed something inside it. */
function removedDecisionOf(params: RemovedDecisionOfParams): DecisionRequiredReason | undefined {
	const { removalBase, node } = params
	return removalBase.kind === 'template-base' && removalBase.pairing?.removedButChanged.has(node.id)
		? 'removed-but-changed'
		: undefined
}

/**
 * An element the newer version adds that the project deleted (given the version the IED was placed from): one only the
 * device's tool may delete is put back (`notPermitted`), waiting for a decision under `notPermitted: 'decide'`; any other
 * waits for one when the newer version changed it (`deleted-but-changed`).
 */
function deletedNodeOf(params: {
	node: DiffNode
	sourceId: string
	params: { removalBase: RemovalBase; valueOwnership: ValueOwnership }
}): DiffNode {
	const { node, sourceId } = params
	const { removalBase, valueOwnership } = params.params
	if (removalBase.kind !== 'template-base') return node
	if (valueOwnership.notPermitted.deletions.has(sourceId))
		return {
			...node,
			notPermitted: true,
			...(valueOwnership.notPermitted.rule === 'decide'
				? { requiresDecision: 'not-permitted' as const }
				: {}),
		}
	return removalBase.pairing?.deletedButChanged.has(sourceId)
		? { ...node, requiresDecision: 'deleted-but-changed' }
		: node
}

/** The elements the diff leaves out, with what the project deleted and the newer version left as the base had it. */
function withStaysDeleted(params: WithStaysDeletedParams): ReadonlySet<string> | undefined {
	const { notSelected, basePairing, valueOwnership } = params
	if (!basePairing) return notSelected
	const staysDeleted = staysDeletedIn({
		basePairing,
		deviceOwned: valueOwnership.notPermitted.deletions,
		fixedDataSets: valueOwnership.policy.fixedDataSets,
	})
	if (staysDeleted.size === 0) return notSelected
	return new Set([...(notSelected ?? []), ...staysDeleted])
}

/** A kept, unchanged instance reference (a multi-instance sibling link — see {@link diffMatched}). */
function unchangedRefNode(node: AnyTreeRecord): DiffNode {
	return { change: 'unchanged', tagName: node.tagName, instanceRef: toRef(node), children: [] }
}

/**
 * The template-space reference identities of a node's own REFERENCE children: by the uuids they name and, when a
 * reference may pair by name (`byName`), by the names of their targets. A leftover instance reference whose identity
 * is among them is a multi-instance sibling (another instance's link to the same template target), not a removal.
 */
async function collectSourceRefIdentities(params: {
	sourceQuery: Core.Query<Config>
	sourceNode: AnyTreeRecord
	byName: boolean
	repeatedLNodeIds: RepeatedLNodeIds
}): Promise<SourceRefIdentities> {
	const { sourceQuery } = params
	const identities: SourceRefIdentities = { uuids: new Set(), names: new Set() }
	for (const child of params.sourceNode.tree) {
		if (!DISPOSABLE_REFERENCE_TAGS.has(child.tagName)) continue
		const uuidIdentity = await referenceIdentity(sourceQuery, child, {
			side: 'source',
			repeatedLNodeIds: params.repeatedLNodeIds,
		})
		if (uuidIdentity) identities.uuids.add(uuidIdentity)
		if (!params.byName) continue
		const nameIdentity = await referenceNameIdentity(sourceQuery, child)
		if (nameIdentity) identities.names.add(nameIdentity)
	}
	return identities
}

/**
 * Whether an unmatched instance reference is a multi-instance sibling of a template reference: by the uuids it names,
 * or by the names of its targets where one carries a placeholder lineage the consumer lets pair by name (`pairedByName`).
 */
async function readMultiInstanceSibling(params: {
	targetQuery: Core.Query<Config>
	instanceChild: AnyTreeRecord
	sourceRefIdentities: SourceRefIdentities
	matchKey: MatchKey
	targetLineages: TargetLineages
	repeatedLNodeIds: RepeatedLNodeIds
	placeholderLineages: PlaceholderLineages
}): Promise<MultiInstanceSibling> {
	const { targetQuery, instanceChild, sourceRefIdentities, matchKey, placeholderLineages } = params
	if (sourceRefIdentities.uuids.size === 0 && sourceRefIdentities.names.size === 0) {
		return { sibling: false }
	}
	const uuidIdentity = await referenceIdentity(targetQuery, instanceChild, {
		side: 'instance',
		matchKey,
		targetLineages: params.targetLineages,
		repeatedLNodeIds: params.repeatedLNodeIds,
	})
	if (uuidIdentity && sourceRefIdentities.uuids.has(uuidIdentity)) return { sibling: true }
	if (sourceRefIdentities.names.size === 0) return { sibling: false }
	const placeholder = await placeholderLineageOf(targetQuery, instanceChild, {
		placeholderLineages,
		targetLineages: params.targetLineages,
	})
	if (!placeholder) return { sibling: false }
	const nameIdentity = await referenceNameIdentity(targetQuery, instanceChild)
	if (!nameIdentity || !sourceRefIdentities.names.has(nameIdentity)) return { sibling: false }
	return { sibling: true, pairedByName: placeholder }
}

// An author-added instance element with no source lineage. Its subtree travels with it.
function targetOnlyNode(node: AnyTreeRecord): DiffNode {
	const children: DiffNode[] = node.tree.map((child) => targetOnlyNode(child))
	return { change: 'target-only', tagName: node.tagName, instanceRef: toRef(node), children }
}

/**
 * Classify an unmatched instance child the template does not know as the project's own. What the engine itself
 * creates (its naming and provenance) is ignored (preserved silently), and so is an element of a tag the consumer
 * maintains itself (`consumerManagedTags`) when it is known not to be the template's; anything else is an
 * author-added `target-only` element. The tree comes unwrapped (`getTree`): an SCL `Private` is already walked
 * through, its children surfaced where it stood; a vendor's `Private` of another namespace is an element of the
 * project's own. An element that may be the template's own, dropped by the newer revision (`mayBeTemplates`:
 * it carries a lineage the engine cannot tell from the project's own — a level of the unit, a fork given no previous
 * revision), is listed whatever the consumer's tags.
 */
function pushInstanceOnly(params: {
	node: AnyTreeRecord
	out: DiffNode[]
	policy: DiffPolicy
	mayBeTemplates: boolean
	/** Set on a data set entry, and why it stays (`DiffNode.reason`). */
	reason?: ElementReason
}): void {
	const { node, out, policy, mayBeTemplates, reason } = params
	if (ENGINE_MANAGED_TAGS.has(node.tagName)) return
	if (!mayBeTemplates && policy.consumerManagedTags.has(node.tagName)) return
	// dialecte-allow argument-mutation: the walk's accumulator of the report's children, filled as it walks
	out.push({ ...targetOnlyNode(node), ...(reason ? { reason } : {}) })
}

async function computeAttributeChanges(params: {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
	namesFollow: NamesFollow
	retargetUuids?: ReadonlySet<string>
	/** What the walk paired by uuid or key: see `ReferenceRetargets.redirected`. */
	redirected?: RedirectedSourceUuids
	typeComparison: TypeComparison
	boundLogicalNodeTypes: BoundLogicalNodeTypes
	valueOwnership: ValueOwnership
}): Promise<AttributeComparison> {
	const { sourceQuery, targetQuery, sourceNode, instanceNode, namesFollow, typeComparison } = params
	const { retargetUuids, redirected } = params
	const sourceAttributes = await sourceQuery.any.getAttributes(sourceNode)
	const instanceAttributes = await targetQuery.any.getAttributes(instanceNode)
	const desired = visibleAttributes({
		record: sourceNode,
		attributes: sourceAttributes,
		counterpartAttributes: instanceAttributes,
		namesFollow,
		...(retargetUuids
			? { retargets: { uuids: retargetUuids, sourceIs: 'attributes', redirected } }
			: {}),
	})
	const current = visibleAttributes({
		record: instanceNode,
		attributes: instanceAttributes,
		counterpartAttributes: sourceAttributes,
		namesFollow,
		...(retargetUuids
			? { retargets: { uuids: retargetUuids, sourceIs: 'counterpart', redirected } }
			: {}),
	})
	const { valueOwnership } = params
	const systemSettings = valueOwnership.policy.configurable.get(sourceNode.id)
	const takenOver = valueOwnership.takeOver.all || valueOwnership.takeOver.ids.has(instanceNode.id)
	const edited = editedAttributesOf({
		edits: valueOwnership.notPermitted,
		instanceId: instanceNode.id,
	})
	const verdicts = attributeVerdictsOf({
		view: valueOwnership.threeWay,
		instanceId: instanceNode.id,
	})
	const owned = projectOwnedAttributes({
		tagName: instanceNode.tagName,
		instanceAttributes,
		sourceAttributes,
		sourceRecord: sourceNode,
		namesFollow,
		bindingFollows: retargetUuids !== undefined,
		boundLogicalNodeTypes: params.boundLogicalNodeTypes,
		projectNamesLogicalDevices: valueOwnership.projectNamesLogicalDevices,
		systemSettings,
		takenOver,
		notPermittedKept: new Set(edited.kept.keys()),
		threeWayNames: new Set(verdicts.keys()),
	})

	const comparison: AttributeComparison = { changes: [], typeChanges: [], kept: [] }
	for (const name of new Set([...Object.keys(desired), ...Object.keys(current)])) {
		const before = current[name]
		const after = desired[name]
		if (before === after) continue
		listDifference({
			difference: { name, before, after },
			owned,
			listedAs: comparison.changes,
			comparison,
		})
	}
	// the shared attributes the project and the newer version differ on, given the version the IED was placed from
	for (const [name, verdict] of verdicts) {
		const change: AttributeChange = {
			name,
			before: current[name],
			after: desired[name],
			...(verdict.base === undefined ? {} : { base: verdict.base }),
		}
		if (verdict.verdict === 'write') {
			comparison.changes.push(change)
			if (verdict.takenOver) comparison.takenOver = true
		} else if (verdict.reason) {
			comparison.kept.push({
				...change,
				reason: verdict.reason,
				...(verdict.undecided ? { undecided: true as const } : {}),
			})
		}
	}
	// what the project edited of the device's parts, overwritten or kept: said in the item
	comparison.changes = comparison.changes.map((change) =>
		edited.listed.has(change.name)
			? { ...change, notPermitted: true, ...baseOf(edited.listed.get(change.name)) }
			: change,
	)
	comparison.kept = comparison.kept.map((change) =>
		edited.kept.has(change.name)
			? {
					...change,
					...baseOf(edited.kept.get(change.name)),
					...undecidedOf(edited.kept.get(change.name)),
				}
			: change,
	)
	// an edit of the device's part the consumer took the device file's over: listed as a change, taken over
	if (
		valueOwnership.notPermitted.rule === 'decide' &&
		edited.listed.size > 0 &&
		comparison.changes.some((change) => edited.listed.has(change.name))
	)
		comparison.takenOver = true
	// a setting the consumer took over is listed as a change, taken over
	if (
		takenOver &&
		systemSettings &&
		comparison.changes.some(
			(change) => systemSettings.has(change.name) || systemSettings.has(EVERY_ATTRIBUTE),
		)
	)
		comparison.takenOver = true
	// a type reference is compared by the type it names, each read in its own document
	const typeDifferences = await typeChangesOf(sourceQuery, {
		targetQuery,
		sourceNode,
		instanceNode,
		comparison: typeComparison,
	})
	for (const difference of typeDifferences) {
		listDifference({ difference, owned, listedAs: comparison.typeChanges, comparison })
	}
	// a fork: what the newer revision re-targets onto an element the fork does not hold keeps its target
	const unresolved = retargetUuids
		? unresolvedRetargets({
				tagName: instanceNode.tagName,
				sourceAttributes,
				instanceAttributes,
				uuids: retargetUuids,
			})
		: []
	if (unresolved.length > 0) comparison.unresolvedRetargets = unresolved
	return comparison
}

/** The value the base held, as an item says it. */
function baseOf(edit: NotPermittedEdit | undefined): { base?: string } {
	return edit?.base === undefined ? {} : { base: edit.base }
}

/** Whether a kept edit waits for a decision, as an item says it. */
function undecidedOf(edit: { undecided?: boolean } | undefined): { undecided?: true } {
	return edit?.undecided ? { undecided: true } : {}
}

/** List a difference where it belongs: kept when the project owns it and says so, nowhere when it owns it silently. */
function listDifference(params: {
	difference: AttributeChange
	owned: ProjectOwnedAttributes
	listedAs: AttributeChange[]
	comparison: AttributeComparison
}): void {
	const { difference, owned, listedAs, comparison } = params
	const keptReason = owned.listedAsKept.get(difference.name)
	if (keptReason) comparison.kept.push({ ...difference, reason: keptReason })
	else if (!owned.attributes.has(difference.name)) listedAs.push(difference)
}

/**
 * Assemble the per-instance {@link ReportInstance}s into the consumer-facing
 * {@link DiffReport}: `summary` sums every instance's primary tree and
 * `needsDecisions` is true when any instance has a decision group.
 */
export function assembleReport(params: {
	instances: ReportInstance[]
	/** Among `instances`, those of the template itself — not the functions an application composes. */
	templateRoots: ReportInstance[]
}): DiffReport {
	const { instances, templateRoots } = params
	const summary = instances.reduce<DiffSummary>(
		(acc, instance) => {
			const instanceSummary = summarize(instance.tree)
			return {
				added: acc.added + instanceSummary.added,
				removed: acc.removed + instanceSummary.removed,
				modified: acc.modified + instanceSummary.modified,
				moved: acc.moved + instanceSummary.moved,
				kept: acc.kept + instanceSummary.kept,
				...(acc.undecided || instanceSummary.undecided
					? { undecided: (acc.undecided ?? 0) + (instanceSummary.undecided ?? 0) }
					: {}),
			}
		},
		{ added: 0, removed: 0, modified: 0, moved: 0, kept: 0 },
	)
	return {
		instances,
		// Fast track (no decisions) for a first-time instantiate: an instance with no
		// existing root (`rootRef` undefined) is headless-applied even though it carries
		// an `added` group. Only an EXISTING instance with changes needs a decision.
		needsDecisions: instances.some(
			(instance) =>
				instance.rootRef !== undefined &&
				(instance.groups.length > 0 || (summarize(instance.tree).undecided ?? 0) > 0),
		),
		summary,
		mappings: collectReportMappings(instances),
		templateInstances: templateRoots.flatMap((instance) =>
			instance.rootRef ? [instance.rootRef] : [],
		),
	}
}

/**
 * Every mapping of the reported instances, once per shared source element. A choice is made per
 * source element and reaches every instance that has yet to be given a mapping for it: when one
 * instance already carries its mapping (locked) and another does not, the one still to decide is
 * the one listed. The mapping each instance carries is on the instance itself.
 */
function collectReportMappings(instances: readonly ReportInstance[]): ReportMapping[] {
	const mappingsBySourceId = new Map<string, ReportMapping>()
	for (const instance of instances) {
		for (const mapping of instance.mappings) {
			const listed = mappingsBySourceId.get(mapping.id)
			if (!listed || (listed.locked && !mapping.locked)) mappingsBySourceId.set(mapping.id, mapping)
		}
	}
	return [...mappingsBySourceId.values()]
}

/** Whether an instance element was created from a source element: it carries its uuid as lineage. */
async function carriesLineageOf(params: {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
	matchKey: MatchKey
}): Promise<boolean> {
	const { sourceQuery, targetQuery, sourceNode, instanceNode, matchKey } = params
	const sourceUuid = await sourceQuery.any.getAttribute(sourceNode, { name: 'uuid' })
	if (!sourceUuid) return false
	const lineage = await targetQuery.any.getAttribute(instanceNode, { name: matchKey })
	return lineage === sourceUuid
}

/** Every decision group across all instances — the flat surface the decision engine consumes. */
export function allGroups(report: DiffReport): DecisionGroup[] {
	return report.instances.flatMap((instance) => instance.groups)
}

/** All element ids in a diff tree, by side (`instanceRef` for staged/existing, `sourceRef` for added). */
export function collectTreeIds(params: {
	root: DiffNode
	side: 'instanceRef' | 'sourceRef'
}): string[] {
	const { root, side } = params
	const ids: string[] = []
	function visit(node: DiffNode): void {
		const id = node[side]?.id
		if (id) ids.push(id)
		for (const child of node.children) visit(child)
	}
	visit(root)
	return ids
}

function summarize(...roots: readonly DiffNode[]): DiffSummary {
	const summary: DiffSummary = { added: 0, removed: 0, modified: 0, moved: 0, kept: 0 }
	function visit(node: DiffNode): void {
		if (node.change === 'added') summary.added++
		else if (node.change === 'removed') summary.removed++
		else if (node.change === 'modified') summary.modified++
		else if (node.change === 'moved') summary.moved++
		summary.kept += (node.keptAttributeChanges?.length ?? 0) + (node.keptTextChange ? 1 : 0)
		const undecided =
			(node.keptAttributeChanges?.filter((change) => change.undecided).length ?? 0) +
			(node.keptTextChange?.undecided ? 1 : 0)
		if (undecided > 0) summary.undecided = (summary.undecided ?? 0) + undecided
		for (const child of node.children) visit(child)
	}
	for (const root of roots) visit(root)
	return summary
}

/**
 * The name a rename ends with where a sibling holds it: numbered as the apply numbers it once every rename of the
 * parent is written (`numberRenames`), the change listing the name written.
 */
async function numberRenamedNodes(params: {
	targetQuery: Core.Query<Config>
	parentRef: Scl.Ref<Scl.ElementsOf>
	renamed: readonly RenamedNode[]
}): Promise<void> {
	const { targetQuery, parentRef } = params
	const renames = params.renamed.flatMap(({ node, child }) => {
		const change = node.attributeChanges?.find((attributeChange) => attributeChange.name === 'name')
		return change?.after ? [{ node, child, change, name: change.after }] : []
	})
	if (renames.length === 0) return
	const names = await numberRenames(targetQuery, { parentRef, renames })
	for (const [index, { change }] of renames.entries()) change.after = names[index]
}
