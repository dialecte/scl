import { foldCrossCuttingSatellites } from './cross-cutting-satellites'
import { createPlacementListing } from './placement-listing'
import { withPrimaryMoves } from './primary-moves'
import { reportAsd } from './report-asd'
import { reportFsd } from './report-fsd'
import { buildReportInstance } from './report-instance'
import { linkIedCopies, reportIedCopies } from './report-ssd-ied-copies'
import { reportTopologyFrame } from './report-topology-frame'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { readSatelliteIndex } from '@/v2019C1/extensions/lifecycle/cross-cutting/applied-satellites'
import { readHeldApplications } from '@/v2019C1/extensions/lifecycle/cross-cutting/held-applications'
import { assembleReport } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { addDroppedGroups, placeFor } from '@/v2019C1/extensions/lifecycle/engine/group'
import { linkPlacementDependencies } from '@/v2019C1/extensions/lifecycle/engine/link-placement-dependencies'
import { resolveRemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import {
	collectComposedFunctionUuids,
	readsApplicationOutside,
	WHOLE_SSD_SCOPE,
} from '@/v2019C1/extensions/lifecycle/instance'
import {
	describeCarriedIedPlacement,
	linkCarriedIedBindings,
	readCarriedIeds,
	readScopeBoundIeds,
} from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import {
	readIedNameClaims,
	resolveIedCollisions,
	withNameClaim,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { readInputProposals } from '@/v2019C1/extensions/lifecycle/layers/ied/input-proposals'
import { addedOfTags } from '@/v2019C1/extensions/lifecycle/layers/ied/link-specification-bindings'
import { SPECIFICATION_BINDING_TAGS } from '@/v2019C1/extensions/lifecycle/layers/ied/link-specification-bindings.constants'
import { readSourceSubNetworks } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { readIedCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication'
import {
	describePlacementMappings,
	findDroppedPrimaries,
	findLanding,
	pinLeftOut,
	resolveSsdEvidence,
	resolveSsdScope,
	resolvePlacementMappings,
	resolvePrimaryParents,
	resolveFrameLandings,
	resolveLandedLevels,
	resolveTopologyReconcilables,
	resolveUnitPlacement,
	withLandedLevels,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type { SatelliteFoldTarget } from './cross-cutting-satellites.types'
import type { PlacementListing } from './placement-listing.types'
import type { IedCopiesReport } from './report-ssd-ied-copies.types'
import type {
	AssertNoCarriedIedsParams,
	FoldFrameSatellitesParams,
	ReportCarriedIedsParams,
	ReportUpdatedIedCopiesParams,
} from './report-ssd.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type {
	IedCollisions,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type {
	DecisionGroup,
	DiffReport,
	ReportInstance,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { ScopeCache, SsdTemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type {
	PrimaryPlace,
	PrimaryMove,
	ResolvePrimaryParentsParams,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { PlacementLevel } from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { SsdEvidence } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-ssd-evidence.types'
import type {
	DecisionMappings,
	ReportMapping,
	ReportPass,
} from '@/v2019C1/extensions/lifecycle/mapping'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

/**
 * Report (read-only) what instantiating / updating an SSD would change: the union of the
 * per-primary reports for the scope's Applications (each cascading to its composed Functions,
 * via {@link reportAsd}) and its standalone Functions ({@link reportFsd}). The instances are
 * merged into one {@link DiffReport}, so `groups` covers every primary and the fast/full
 * classification holds across the whole SSD. On a first placement, a variable or a behaviour description is
 * listed once, with the first primary it applies to; what applies to the levels only, or what they hold applying to
 * no primary, with the frame.
 *
 * The scope is the element the consumer names, or the whole template its `TEMPLATE` scaffolding holds when it names
 * that or nothing; several named substations with no `TEMPLATE` above them and none chosen is refused with
 * `SSD_SCOPE_AMBIGUOUS`.
 *
 * A substation template's own report (`carriesIeds`) places with a first placement the IEDs of the file the LNodes it
 * adds are bound to (see `boundIeds`; an LNode of a level above the scope, which it does not write, carries none): one
 * instance per IED, after the frame and the primaries, as `report.ied` reports a first placement of an IED (no root,
 * every element added, its connections as companions, a taken name asked for under `collisions: 'refuse'`, which
 * needs decisions); an LNode such an IED implements depends on the IED's group (see `linkCarriedIedBindings`). An
 * update places none: a template's update (`carriesIeds`) reports the IED copy of each instance it covers as an instance of
 * its own, after the primaries, and tells of the copies it leaves as they are and the IEDs an instance lacks, never
 * added again (see `reportIedCopies`). A fork of a scope whose own LNodes are bound to IEDs is refused with `OPTION_NOT_AVAILABLE`
 * (`meta: { option: 'scenario', value: 'fork' }`).
 */
export async function reportSsd(
	query: Core.Query<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		/**
		 * The element of the SSD the consumer names (see {@link resolveSsdScope}): a named level is the scope, the
		 * `TEMPLATE` scaffolding is walked down to the units it holds, placed whole. None: read from the file.
		 */
		scopeRef?: Scl.Ref<TopologyStructuralTag>
		targetParent: Scl.Ref<Scl.ElementsOf>
		scenario?: LifecycleScenario
		/** Default true; false for the specification beside an IED, whose elements the IED walk pairs: no name matching. */
		matchesByName?: boolean
		/**
		 * The frames and the primaries the report reaches (see `SsdTemplateScope`): those under the element the consumer
		 * started from, or the instances one IED's specification holds, another placement's on the same level left out.
		 * Absent: every instance.
		 */
		templateScope?: SsdTemplateScope
		/** The evidence of instances the entry read for its refusal: reused, not read again. */
		evidence?: SsdEvidence
		/** The run's membership memo, made with the scope. */
		scopeCache?: ScopeCache
		/** The template's elements the report leaves out beyond what its scope does (record ids). */
		leftOut?: ReadonlySet<string>
		/** The one instance of the unit a primary the template gained is placed in: see `ResolvePrimaryParentsParams`. */
		gainedIn?: Scl.Ref<Scl.ElementsOf>
		/** The consumer's choices for the shared elements the applications refer to. */
		decisionMappings?: DecisionMappings
		/** What the whole report already listed and named. */
		pass?: ReportPass
		/**
		 * What tells an element the source dropped from one the project added, read once for the whole report.
		 * Default: the scenario's, a fork given no previous revision.
		 */
		removalBase?: RemovalBase
		/** What the consumer's resolution tells the diff, read once: see `DiffPolicy`. */
		diffPolicy: DiffPolicy
		/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
		placeholderLineages?: PlaceholderLineages
		/**
		 * The IEDs of the file the scope's LNodes are bound to are placed with it: a substation template's own report.
		 * Not when the report of an IED places the specification beside it.
		 */
		carriesIeds?: boolean
		/** What a first placement does with a carried IED whose name the project holds: see `IedCollisions`. */
		collisions?: IedCollisions
	},
): Promise<DiffReport> {
	const { sourceQuery, scopeRef, targetParent, scenario, decisionMappings } = params
	const templateScope = params.templateScope ?? WHOLE_SSD_SCOPE
	const scopeCache = params.scopeCache ?? new Map<string, boolean>()

	const resolved = await resolveSsdScope(sourceQuery, { ref: scopeRef })
	if (!resolved) return assembleReport({ instances: [], templateRoots: [] })
	const scope = params.leftOut
		? { ...resolved, leftOut: new Set([...resolved.leftOut, ...params.leftOut]) }
		: resolved
	const { root } = scope

	const { applications, standaloneFunctions } = await resolveTopologyReconcilables(sourceQuery, {
		scopeRef: root,
		leftOut: scope.leftOut,
	})

	// the topology frame's own structural changes (Bay attrs / BayType / equipment), fn/app excluded;
	// one ReportInstance per bay when a bay-typical was instantiated more than once
	// a first placement: asked for, or the project holds no instance of the scope yet
	const policy = scenarioPolicy({ scenario })
	const { matchKey, namesFollow } = policy
	const removalBase =
		params.removalBase ??
		(await resolveRemovalBase({ policy, sourceQuery, target: query, within: scope.root }))
	// a fork keeps the file's identity: a scope whose own LNodes are bound to IEDs is refused before anything is diffed
	if (params.carriesIeds && scenario === 'fork') {
		const scopeIeds = await readScopeBoundIeds(sourceQuery, {
			scopeRef: root,
			leftOut: scope.leftOut,
		})
		assertNoCarriedIeds({ carriedIeds: scopeIeds })
	}
	// the entry's evidence stands for a scoped target; otherwise it is read here
	const evidence =
		policy.matchesInstances &&
		(params.evidence ??
			(await resolveSsdEvidence(query, {
				sourceQuery,
				scopeRef: root,
				applicationRefs: applications,
				standaloneFunctions,
				matchKey,
				leftOut: scope.leftOut,
				scope: templateScope,
				scopeCache,
				scopedMiss: policy.scopedMiss,
			})))
	const firstPlacement = !evidence || evidence.firstPlacement
	// where each level of the template lands, on a first placement
	const placementLevels = firstPlacement
		? await resolvePlacementMappings(query, {
				sourceQuery,
				scopeRef: root,
				anchor: targetParent,
				decisionMappings,
				rootIsContext: scope.scaffolding,
				leftOut: scope.leftOut,
			})
		: []
	const rootLevel = placementLevels.find((level) => level.sourceRef.id === root.id)
	const mappedOnto = rootLevel?.resolved.existing
		? (toRef(rootLevel.resolved.existing) as Scl.Ref<Scl.ElementsOf>)
		: undefined

	// each level below the root lands on the element it is mapped onto, or is new
	// a unit the scope leaves out is never matched to what the project holds
	const pinnedMatches = pinLeftOut({ pinnedMatches: new Map(), leftOut: scope.leftOut })
	for (const level of placementLevels) {
		if (level.context || level.sourceRef.id === root.id) continue
		pinnedMatches.set(level.sourceRef.id, level.resolved.existing?.id)
	}

	// on an update, each instance lists the levels it sits on and those the template gained — read
	// once per instance, with where each level stands for the primaries the template gained
	const {
		instances: frameInstances,
		instanceLevelsList,
		matchChoices,
	} = await reportTopologyFrame(query, {
		sourceQuery,
		scopeRef: root,
		scenario,
		matchesByName: params.matchesByName,
		matchKey,
		firstPlacement,
		frameScope: templateScope.frames,
		scopeCache,
		mappedOnto,
		pinnedMatches,
		decisionMappings,
		removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
		namesFollow,
		leftOut: scope.leftOut,
	})
	// the applications and functions each instance holds that the newer template no longer does
	for (const frameInstance of frameInstances) {
		if (!frameInstance.rootRef) continue
		const dropped = await findDroppedPrimaries(query, {
			sourceQuery,
			scopeRef: root,
			frameInstance: frameInstance.rootRef,
			matchKey,
			removalBase,
			leftOut: scope.leftOut,
			primaryTargets: templateScope.owned,
		})
		const groups = addDroppedGroups({ reportInstance: frameInstance, dropped })
		await linkToComposingApplications(query, { groups })
	}

	// the levels are listed first, the shared elements follow
	const [placedFrame] = frameInstances
	if (placedFrame && placementLevels.length > 0) {
		const placementMappings = await describePlacementMappings(query, { levels: placementLevels })
		placedFrame.mappings = [...placementMappings, ...placedFrame.mappings]
	}
	// the primaries are reported from where the template lands: the deepest level of the project
	// its unit sits on or below — the element the consumer started from when there is none
	const landing = findLanding({ placementLevels, levelId: root.id }) ?? targetParent
	// a first placement places what applies to the unit, what its levels hold, and a function its applications share,
	// once
	const placementListing = firstPlacement
		? await listUnitPlacement(query, {
				sourceQuery,
				matchKey,
				scopeRef: root,
				applicationRefs: applications,
				standaloneFunctions,
				leftOut: scope.leftOut,
				placementLevels,
			})
		: undefined

	// the satellites of the template, read once for every primary and every placement
	const index = placementListing?.index ?? (await readSatelliteIndex(sourceQuery))

	// on an update, a primary the template gained is placed in each instance of the unit: listed once
	// per instance (for the level the instance sits on), each decided on its own — as the apply
	// places it. Where its level is not written yet, it is reported from the level the instance sits on.
	const primaryInstances: ReportInstance[] = []
	// the match choices the primaries offer, with the frame's: the report's own, one per choice whatever the places
	const matchesOffered = new Map<string, ReportMapping>(
		matchChoices.map((choice) => [choice.id, choice]),
	)
	// the held primaries the revision puts on another level of their instance of the unit
	const primaryMoves: PrimaryMove[] = []
	for (const applicationRef of applications) {
		const { places, moves, gained } = await findPrimaryPlaces(query, {
			sourceQuery,
			primaryRef: applicationRef,
			anchor: landing,
			unitId: root.id,
			instanceLevelsList,
			matchKey,
			gainedIn: params.gainedIn,
			// a first placement matches none of the project's: the scope reaches nothing there
			scope: firstPlacement ? undefined : templateScope.primaries,
			scopeCache,
		})
		primaryMoves.push(...moves)
		// an application the project holds only above the scope, composing a function in it: its functions are reported,
		// it is read, never placed (Q1)
		const readOnly =
			gained &&
			places.length === 0 &&
			!firstPlacement &&
			templateScope.primaries.kind !== 'whole' &&
			!templateScope.owned &&
			(await readsApplicationOutside(query, {
				sourceQuery,
				applicationRef,
				scope: templateScope.primaries,
				scopeCache,
				policy,
			}))
		for (const { parent, placedFor } of readOnly ? [{ parent: landing }] : places) {
			const report = await reportAsd(query, {
				placementListing,
				pass: params.pass,
				sourceQuery,
				applicationRef,
				// placed for an instance of the unit: a new one, whatever another instance holds
				scenario,
				matchesByName: params.matchesByName,
				placesFresh: gained && !readOnly,
				scope: templateScope.primaries,
				scopeCache,
				decisionMappings,
				anchor: parent ?? placedFor ?? landing,
				removalBase,
				diffPolicy: params.diffPolicy,
				placeholderLineages: params.placeholderLineages,
				index,
				// the scope's standalone functions: one an application stops composing is updated as such
				standaloneFunctions,
			})
			primaryInstances.push(...placedInstances({ instances: report.instances, placedFor }))
			for (const choice of report.mappings.filter(isMatchMapping))
				matchesOffered.set(choice.id, choice)
		}
	}
	for (const functionRef of standaloneFunctions) {
		const { places, moves, gained } = await findPrimaryPlaces(query, {
			sourceQuery,
			primaryRef: functionRef,
			anchor: landing,
			unitId: root.id,
			instanceLevelsList,
			matchKey,
			gainedIn: params.gainedIn,
			// a first placement matches none of the project's: the scope reaches nothing there
			scope: firstPlacement ? undefined : templateScope.primaries,
			scopeCache,
		})
		primaryMoves.push(...moves)
		for (const { parent, placedFor } of places) {
			const report = await reportFsd(query, {
				placementListing,
				pass: params.pass,
				sourceQuery,
				functionRef,
				targetParent: parent ?? placedFor ?? landing,
				scenario,
				matchesByName: params.matchesByName,
				placesFresh: gained,
				// a function the template gained is offered to be matched with the project's own of its name
				matchesGainedByName: !firstPlacement,
				scope: templateScope.primaries,
				scopeCache,
				decisionMappings,
				removalBase,
				diffPolicy: params.diffPolicy,
				placeholderLineages: params.placeholderLineages,
			})
			primaryInstances.push(...placedInstances({ instances: report.instances, placedFor }))
			for (const choice of report.mappings.filter(isMatchMapping))
				matchesOffered.set(choice.id, choice)
		}
	}

	// what applies to the levels only, and what they hold applying to no primary placed, goes with the frame
	if (placedFrame && placementListing) {
		// what the functions and the frame of the unit carry naming what the placement does not place (a node the template
		// does not hold, an element left out): not written, told of with the frame
		const carriedNotPlaced = placementListing.carried.referencesNotPlaced
		if (carriedNotPlaced.length > 0) {
			placedFrame.referencesNotPlaced = [
				...(placedFrame.referencesNotPlaced ?? []),
				...carriedNotPlaced,
			]
		}
		await foldFrameSatellites(query, {
			sourceQuery,
			placedFrame,
			scopeRef: root,
			anchor: landing,
			matchKey,
			removalBase,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
			namesFollow,
			leftOut: scope.leftOut,
			placementListing,
		})
	}

	// the IEDs the LNodes a first placement adds are bound to
	const carriedIeds =
		params.carriesIeds && firstPlacement
			? await readCarriedIeds(sourceQuery, {
					scopeRef: root,
					placedLNodeIds: addedLNodeIds([...frameInstances, ...primaryInstances]),
				})
			: []
	// the IEDs the scope carries, placed for the first time with it, after the frame and the primaries
	const carriedInstances = firstPlacement
		? await reportCarriedIeds(query, {
				sourceQuery,
				carriedIeds,
				matchKey,
				diffPolicy: params.diffPolicy,
				placeholderLineages: params.placeholderLineages,
				collisions: params.collisions,
				placementIdentity: policy.placementIdentity,
			})
		: []

	// what lands in a level the placement adds goes with it, a reference with what it points at
	const placementScopes = listPlacementScopes({
		firstPlacement,
		frameInstances,
		primaryInstances,
		carriedInstances,
	})
	for (const scope of placementScopes) {
		await linkPlacementDependencies(sourceQuery, { instances: scope, index })
	}
	// an LNode a carried IED implements goes with the IED
	linkCarriedIedBindings({
		carriedIeds,
		iedGroups: carriedInstances.flatMap((instance) => instance.groups),
		placementGroups: [...frameInstances, ...primaryInstances].flatMap(
			(instance) => instance.groups,
		),
	})

	// an update of the template cascades to the IED copies of each instance it covers: what an instance gains and binds
	// to a logical node its copy gains goes with the copy
	const iedCopies = await reportUpdatedIedCopies(query, {
		...params,
		scopeRef: root,
		leftOut: scope.leftOut,
		firstPlacement,
		frameInstances,
		primaryInstances,
		policy,
		removalBase,
	})

	// a primary the revision puts on another level is one move, waiting for the level it lands in
	const moved = withPrimaryMoves({ frameInstances, primaryInstances, moves: primaryMoves })
	const report = assembleReport({
		instances: [
			...moved.frameInstances,
			...moved.primaryInstances,
			...carriedInstances,
			...iedCopies.instances,
		],
		templateRoots: moved.frameInstances,
	})
	report.mappings = [...report.mappings, ...matchesOffered.values()]
	if (iedCopies.warnings.length > 0)
		report.warnings = [...(report.warnings ?? []), ...iedCopies.warnings]
	// a template update started below the level the unit sits on leaves that level out: told of
	if (evidence && !evidence.firstPlacement && policy.scopedMiss === 'refuse') {
		for (const frame of evidence.above ?? []) {
			report.warnings = [
				...(report.warnings ?? []),
				{
					code: 'template-part-not-updated',
					reason: 'started-below-frame',
					template: { tagName: root.tagName, id: root.id },
					instance: { tagName: frame.instance.tagName, id: frame.instance.id },
				},
			]
		}
	}
	// a level nothing is decided for is the consumer's to choose before anything is written
	if (placementLevels.some((level) => level.undecided)) report.needsDecisions = true
	// a carried IED waiting for a name is the consumer's to name before anything is written
	if (carriedInstances.some(waitsForName)) report.needsDecisions = true
	// the unit named came with the units linked to it: the report says which it acts on
	if (scope.units.length > 1) report.scopeUnits = scope.units
	return report
}

/**
 * The listing of a first placement of the unit: what it places — its applications, the functions they compose
 * wherever they sit, its standalone functions —, what the references of what travels with it may name, what it leaves
 * out.
 */
async function listUnitPlacement(
	query: Core.Query<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		matchKey: MatchKey
		scopeRef: Scl.Ref<TopologyStructuralTag>
		applicationRefs: readonly Scl.Ref<'Application'>[]
		standaloneFunctions: readonly Scl.Ref<'Function'>[]
		leftOut: ReadonlySet<string>
		/** Where each level of the template lands: a reference to a level above the unit names where it landed. */
		placementLevels: readonly PlacementLevel[]
	},
): Promise<PlacementListing> {
	const { sourceQuery, scopeRef, applicationRefs, standaloneFunctions, leftOut } = params
	const unit = await resolveUnitPlacement(sourceQuery, { scopeRef, applicationRefs, leftOut })
	const landingIds = new Set(
		params.placementLevels.map(function sourceIdOf(level) {
			return level.sourceRef.id
		}),
	)
	const landedLevels = await resolveLandedLevels(sourceQuery, {
		primaryRef: scopeRef,
		landsOn: function landsSomewhere(level) {
			return landingIds.has(level.id)
		},
	})
	// what the project holds applying to what the placement lands on, as the apply reads it
	const landings = await resolveFrameLandings(query, {
		sourceQuery,
		placementLevels: params.placementLevels,
		matchKey: params.matchKey,
	})
	const held = await readHeldApplications({
		landings,
		projectQuery: query,
		matchKey: params.matchKey,
	})
	return createPlacementListing(sourceQuery, {
		scope: withLandedLevels({ scope: unit.scope, levels: landedLevels }),
		held,
		landings,
		primaryRefs: [...applicationRefs, ...standaloneFunctions, ...unit.composedRefs],
		leftOut,
		frame: { primaryRef: scopeRef, composedRefs: unit.composedRefs },
	})
}

/**
 * Fold into the placed frame the satellites the placement places that no primary listed: what applies to its levels or
 * their equipment only, what they hold applying to them. The report of the frame is folded in place.
 */
async function foldFrameSatellites(
	query: Core.Query<Config>,
	params: FoldFrameSatellitesParams,
): Promise<void> {
	const { placedFrame } = params
	const frameReport: SatelliteFoldTarget = {
		root: placedFrame.tree,
		groups: placedFrame.groups,
		mappings: placedFrame.mappings,
		referencesNotPlaced: placedFrame.referencesNotPlaced,
	}
	await foldCrossCuttingSatellites(query, {
		sourceQuery: params.sourceQuery,
		primaryRef: params.scopeRef,
		report: frameReport,
		anchor: params.anchor,
		matchKey: params.matchKey,
		removalBase: params.removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
		namesFollow: params.namesFollow,
		scope: params.placementListing.scope,
		placementListing: params.placementListing,
		frame: true,
		leftOut: params.leftOut,
	})
	placedFrame.mappings = frameReport.mappings ?? []
	if (frameReport.referencesNotPlaced)
		placedFrame.referencesNotPlaced = frameReport.referencesNotPlaced
	placedFrame.upToDate = placedFrame.groups.length === 0
}

/**
 * Where a primary is reported: once, from where the template lands — unless the template gained it
 * since its unit was placed: then from the level each instance holds for it, listed for each instance
 * (`placedFor`, the level the instance sits on) when there are several.
 */
async function findPrimaryPlaces(
	query: Core.Query<Config>,
	params: ResolvePrimaryParentsParams,
): Promise<{ places: PrimaryPlace[]; moves: PrimaryMove[]; gained: boolean }> {
	const once = [{ parent: params.anchor }]
	// one instance named for what is gained: placed there or nowhere, never where the consumer started from; a scope that
	// is not whole places it in the frames in the scope only
	const scoped = params.scope !== undefined && params.scope.kind !== 'whole'
	if (params.instanceLevelsList.length === 0 && !params.gainedIn && !scoped)
		return { places: once, moves: [], gained: false }

	const { gained, places, moves } = await resolvePrimaryParents(query, params)
	if (!gained) return { places: once, moves, gained }
	if (places.length === 0) return { places: [], moves, gained }
	if (places.length > 1) return { places, moves, gained }
	const [{ parent, placedFor }] = places
	return { places: [{ parent: parent ?? placedFor ?? params.anchor }], moves, gained }
}

/**
 * The report instances of each placement: on a first placement, all of them, the IEDs it carries included; on an update, each
 * instance of the unit with the primaries placed in it afresh — those listed for it, and those
 * listed once, which land in the one instance there is.
 */
function listPlacementScopes(params: {
	firstPlacement: boolean
	frameInstances: readonly ReportInstance[]
	primaryInstances: readonly ReportInstance[]
	/** The IEDs a first placement carries: none on an update. */
	carriedInstances: readonly ReportInstance[]
}): ReportInstance[][] {
	const { firstPlacement, frameInstances, primaryInstances } = params
	if (firstPlacement) return [[...frameInstances, ...primaryInstances, ...params.carriedInstances]]

	const placed = primaryInstances.filter((instance) => !instance.rootRef)
	return frameInstances.map((frameInstance) => [
		frameInstance,
		...placed.filter(
			(instance) => !instance.placedFor || instance.placedFor.id === frameInstance.rootRef?.id,
		),
	])
}

/** The instances of a report made for one place, each placed under it. */
function placedInstances(params: {
	instances: ReportInstance[]
	placedFor: Scl.Ref<Scl.ElementsOf> | undefined
}): ReportInstance[] {
	const { instances, placedFor } = params
	if (!placedFor) return instances
	for (const instance of instances) placeFor({ instance, placedFor })
	return instances
}

/**
 * Make the removal of each dropped function depend on the removal of the dropped applications composing it: removed
 * while one of them stays, the application would refer to nothing.
 */
async function linkToComposingApplications(
	query: Core.Query<Config>,
	params: { groups: readonly DecisionGroup[] },
): Promise<void> {
	const { groups } = params
	const applicationGroups = groups.filter((group) => group.primary.tagName === 'Application')
	for (const group of groups) {
		const functionRef = group.primary.tagName === 'Function' ? group.primary.instanceRef : undefined
		if (!functionRef) continue
		const functionUuid = await query.any.getAttribute(functionRef, { name: 'uuid' })
		if (!functionUuid) continue
		for (const applicationGroup of applicationGroups) {
			const applicationRef = applicationGroup.primary.instanceRef
			if (!applicationRef) continue
			const composed = await collectComposedFunctionUuids(query, {
				tagName: 'Application',
				id: applicationRef.id ?? '',
			})
			if (composed.has(functionUuid)) group.dependsOn.push(applicationGroup.id)
		}
	}
}

/**
 * One instance per IED the scope carries, each a first placement of the IED as `report.ied` lists it (no root, every
 * element added, its connections as companions of its group), under the project's root, with the inputs from IEDs the
 * placement does not carry it proposes to bind (`inputProposals`, see `readInputProposals`).
 */
async function reportCarriedIeds(
	query: Core.Query<Config>,
	params: ReportCarriedIedsParams,
): Promise<ReportInstance[]> {
	const { sourceQuery, carriedIeds } = params
	if (carriedIeds.length === 0) return []
	const projectRoot = await query.getRoot()
	const anchor = toRef(projectRoot) as Scl.Ref<'SCL'>
	// the inputs from IEDs the placement does not carry, read once for every carried IED
	const proposals = await readInputProposals(query, {
		sourceQuery,
		carriedIeds,
		projectRoot: anchor,
	})
	// each carried IED's name claimed against the project and the others it is placed with, as the apply names them
	const claims =
		resolveIedCollisions(params) === 'refuse'
			? await readIedNameClaims(query, {
					sourceQuery,
					anchor,
					ieds: carriedIeds.map(({ ied }) => ({ iedRef: ied })),
				})
			: []
	// the source Communication, read once for every carried IED
	const descriptions = await readIedCommunications(sourceQuery, {
		ieds: carriedIeds.map(({ ied, name }) => ({ iedRef: ied, iedName: name })),
	})
	const sourceSubNetworks = await readSourceSubNetworks(sourceQuery, { descriptions })
	const instances: ReportInstance[] = []
	for (const [at, { ied }] of carriedIeds.entries()) {
		const instanceDiff = await describeCarriedIedPlacement(query, {
			sourceQuery,
			iedRef: ied,
			description: descriptions[at],
			sourceSubNetworks,
			anchor,
			matchKey: params.matchKey,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
		})
		const built = await buildReportInstance(query, {
			instanceDiff,
			instance: undefined,
			sourceQuery,
			sourceRef: ied,
		})
		// a name the project holds waits for one when the placement asks for it, as for an IED placed alone
		const reportInstance = await withNameClaim(query, {
			reportInstance: built,
			sourceQuery,
			iedRef: ied,
			anchor,
			collisions: params.collisions,
			placementIdentity: params.placementIdentity,
			claim: claims[at],
		})
		const inputProposals = proposals.get(ied.id)
		instances.push(
			inputProposals ? { ...reportInstance, inputProposals: [...inputProposals] } : reportInstance,
		)
	}
	return instances
}

/**
 * The IED copies of the instances an update covers, linked to what the instances gain: none unless the report carries
 * IEDs and the update is a template's. Why not `reportIedUpdate` / `reportSpecificationUpdate`: see `reportIedCopies`.
 */
async function reportUpdatedIedCopies(
	query: Core.Query<Config>,
	params: ReportUpdatedIedCopiesParams,
): Promise<IedCopiesReport> {
	const { carriesIeds, firstPlacement, scenario, frameInstances, primaryInstances, ...read } =
		params
	const none: IedCopiesReport = { instances: [], byFrame: new Map(), warnings: [] }
	if (carriesIeds !== true || firstPlacement || (scenario ?? 'template') !== 'template') return none
	const frames = frameInstances.flatMap((instance) =>
		instance.rootRef ? [instance.rootRef as Scl.Ref<Scl.ElementsOf>] : [],
	)
	const copies = await reportIedCopies(query, { ...read, frames })
	await linkIedCopies(query, {
		sourceQuery: read.sourceQuery,
		copies,
		frameInstances,
		primaryInstances,
	})
	return copies
}

/** Whether a carried IED's group waits for the name it is placed under. */
function waitsForName(instance: ReportInstance): boolean {
	return instance.groups.some((group) => group.needsName !== undefined)
}

/** The source records of the LNodes the groups of the instances add (record ids). */
function addedLNodeIds(instances: readonly ReportInstance[]): Set<string> {
	const added = addedOfTags({
		groups: instances.flatMap((instance) => instance.groups),
		tags: SPECIFICATION_BINDING_TAGS,
	})
	return new Set(added.flatMap(({ node }) => (node.sourceRef?.id ? [node.sourceRef.id] : [])))
}

/**
 * Refuse a fork of a scope carrying IEDs: a fork keeps the file's identity, the IEDs it carries are not placed with
 * it.
 */
function assertNoCarriedIeds(params: AssertNoCarriedIedsParams): void {
	const { carriedIeds } = params
	if (carriedIeds.length === 0) return
	const names = carriedIeds.map((carried) => `"${carried.name}"`).join(', ')
	throwDialecteError(SCL_ERRORS.OPTION_NOT_AVAILABLE, {
		meta: { option: 'scenario', value: 'fork' },
		detail: `report (ssd): a fork does not place the IEDs the scope carries: ${names}`,
	})
}

/** Whether a mapping is the match choice of an element a newer template adds that the project holds by name. */
function isMatchMapping(mapping: ReportMapping): boolean {
	return mapping.kind === 'match'
}
