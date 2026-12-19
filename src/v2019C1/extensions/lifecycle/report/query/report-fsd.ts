import { reportFunction } from './report-function'
import { buildReportInstance } from './report-instance'

import { toRef } from '@dialecte/core/helpers'

import { copyMappingScope } from '@/v2019C1/extensions/lifecycle/copy/copy-mapping-scope'
import { scopeFunctionCarried } from '@/v2019C1/extensions/lifecycle/cross-cutting/carried-satellites'
import { withReferencesNotPlaced } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope'
import { assembleReport } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { nameMatchingOf } from '@/v2019C1/extensions/lifecycle/engine/name-match-of'
import { offerRootByName } from '@/v2019C1/extensions/lifecycle/engine/name-match-root'
import { resolveRemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import { resolveFsdInstances, scopeOfInstance } from '@/v2019C1/extensions/lifecycle/instance'
import { resolveTargetStructure } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/resolve-target-structure'
import {
	describePlacementMappings,
	findLanding,
	resolveLandedLevels,
	resolvePrimaryPlacement,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { readTemplateLevels } from '@/v2019C1/extensions/lifecycle/layers/topology'
import {
	describeKeyPassMatches,
	describeMatchMapping,
} from '@/v2019C1/extensions/lifecycle/mapping/describe-match-mapping'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type { PlacementListing } from './placement-listing.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { SourceFunctionRef } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CarriedScoping } from '@/v2019C1/extensions/lifecycle/cross-cutting/carried-satellites.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { DiffReport, ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { PlacementLevel } from '@/v2019C1/extensions/lifecycle/layers/topology'
import type {
	DecisionMappings,
	ReportMapping,
	ReportPass,
} from '@/v2019C1/extensions/lifecycle/mapping'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * Report (read-only) what `update.fromFsd` would change: a {@link DiffReport}
 * with the fast/full classification. No instance yet -> first-time = fast
 * (`needsDecisions: false`); one or more existing instances with changes -> full.
 *
 * Several instances of one template are allowed under one anchor, so
 * EVERY matching instance is diffed and reported as its own {@link ReportInstance};
 * the decision layer targets a subset (each instance owns its groups).
 *
 * A carried `FunctionCategory` satellite (outside the function subtree) travels
 * as a companion of the function's decision group.
 */
export async function reportFsd(
	query: Core.Query<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		functionRef: SourceFunctionRef
		targetParent: Scl.Ref<Scl.ElementsOf>
		scenario?: LifecycleScenario
		/** Default true; false for the specification beside an IED, whose elements the IED walk pairs: no name matching. */
		matchesByName?: boolean
		/** Placed afresh by a larger operation: a new instance whatever the project holds. */
		placesFresh?: boolean
		/** The instances the report reaches, resolved once by its entry. Absent = every instance. */
		scope?: TemplateScope
		/** The run's membership memo, made with the scope. */
		scopeCache?: ScopeCache
		/** The consumer's choices for the shared elements the function is classified by. */
		decisionMappings?: DecisionMappings
		/**
		 * The function is placed by this operation alone (an FSD): started above the level it was made
		 * for, it lands on the level its template says. Left out when the caller already resolved
		 * where it lands (an application or a topology scope placing its own functions).
		 */
		resolvePlacement?: boolean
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
		 * A function the template gained is offered to be matched with the project's own of its name under `targetParent`:
		 * an update of a substation, whose functions its frame leaves to their own pass.
		 */
		matchesGainedByName?: boolean
		/** On a first placement, the larger one it is part of (a unit of a substation template): see `PlacementListing`. */
		placementListing?: PlacementListing
	},
): Promise<DiffReport> {
	const { sourceQuery, functionRef, targetParent, scenario, decisionMappings } = params
	const { uuid: sourceUuid } = await sourceQuery.getAttributes(functionRef)
	const policy = scenarioPolicy({ scenario, placesFresh: params.placesFresh })
	// the template's levels, read once for the function and each of its instances
	const templateLevels = await readTemplateLevels(sourceQuery)
	const { matchKey, namesFollow } = policy
	const removalBase =
		params.removalBase ??
		(await resolveRemovalBase({ policy, sourceQuery, target: query, within: functionRef }))
	// the instances the scope reaches, as the update reads them; a miss reads here as a first placement: the entry refused it
	const found = await resolveFsdInstances(query, {
		scope: params.scope ?? { kind: 'whole' },
		scopeCache: params.scopeCache ?? new Map(),
		anchor: targetParent,
		sourceUuid,
		policy,
		matchKey,
	})
	// an element of the project carrying the function's own uuid is reported where it sits, even outside the scope
	if (found.kind === 'kept') return reportWhereKept(query, { params, elements: found.elements })
	// a function the template gained: the project's own of its name under its parent is offered as a match, the one
	// matched (by default, or as chosen) taking the update as its instance
	const gainedOffer =
		found.kind === 'first-placement' &&
		params.matchesGainedByName &&
		params.matchesByName !== false &&
		!params.resolvePlacement
			? await offerRootByName(query, {
					sourceQuery,
					rootRef: functionRef,
					parent: targetParent,
					nameMatching: nameMatchingOf({
						scenario,
						instance: targetParent,
						decisionMappings,
					}),
				})
			: undefined
	const rootMatches = gainedOffer
		? [await describeMatchMapping(query, { offer: gainedOffer, placedFor: targetParent })]
		: []
	const instances: readonly AnyTrackedRecord[] =
		found.kind === 'matched' ? found.instances : gainedOffer?.paired ? [gainedOffer.paired] : []

	// no instance yet -> first-time = fast track
	if (instances.length === 0) {
		// where the function lands: where the consumer started, or — started above the level the
		// function was made for — on the level its template says
		const placement = params.resolvePlacement
			? await resolvePrimaryPlacement(query, {
					sourceQuery,
					primaryRefs: [functionRef],
					anchor: targetParent,
					decisionMappings,
				})
			: { levels: [] }
		const templateLevel = placement.levels.at(-1)
		const landing =
			(templateLevel &&
				findLanding({ placementLevels: placement.levels, levelId: templateLevel.sourceRef.id })) ||
			targetParent

		// placed on its own, what the function holds naming what it does not place (a node no file of it holds, another
		// function) is not written, nor a variable it holds left applying to nothing: each reference told of; a reference
		// to a level of the template it lands on (those of the structure where it lands, and the ones its placement adds)
		// names where it landed
		// a copy keeps what it carries as written
		const carried =
			params.placementListing || params.diffPolicy.copySource !== undefined
				? undefined
				: await scopeFunctionPlacedAlone(query, {
						sourceQuery,
						functionRef,
						landing,
						placementLevels: placement.levels,
					})
		// a copy joins the roles the function is allocated to; inside one document it reuses as its own a shared element
		// held by a level it lands inside
		const copied = params.diffPolicy.copySource !== undefined
		const diffPolicy =
			params.diffPolicy.copySource === 'same-document'
				? {
						...params.diffPolicy,
						copy: copyMappingScope({ rootIds: [functionRef.id ?? ''], anchor: landing }),
					}
				: params.diffPolicy
		const instanceDiff = await reportFunction(query, {
			matchesByName: params.matchesByName,
			templateLevels,
			pass: params.pass,
			sourceQuery,
			functionRef,
			instance: undefined,
			matchKey,
			decisionMappings,
			anchor: landing,
			notPlaced: carried?.leaveOut ?? new Set(),
			removalBase,
			diffPolicy,
			joinsRoles: copied,
			placeholderLineages: params.placeholderLineages,
			namesFollow,
			placementListing: params.placementListing,
		})
		const reportInstance = await buildReportInstance(query, {
			instanceDiff,
			instance: undefined,
			sourceQuery,
			sourceRef: functionRef,
		})
		// the levels are listed first, the shared elements follow
		const placementMappings = await describePlacementMappings(query, { levels: placement.levels })
		reportInstance.mappings = [...placementMappings, ...reportInstance.mappings]
		// what the function carries naming a node the template does not hold, with what its satellites left out: told of
		const placed = withReferencesNotPlaced({
			told: reportInstance,
			referencesNotPlaced: carried?.referencesNotPlaced ?? [],
		})

		const report = assembleReport({ instances: [placed], templateRoots: [placed] })
		report.mappings = [...report.mappings, ...rootMatches]
		report.offLevel = placement.offLevel
		// a level nothing is decided for is the consumer's to choose before anything is written
		if (placement.levels.some((level) => level.undecided)) report.needsDecisions = true
		return report
	}

	const reportInstances: ReportInstance[] = []
	// the match choices the instances offer: the report's own, no instance lists them
	const matchChoices: ReportMapping[] = []
	for (const instance of instances) {
		const instanceDiff = await reportFunction(query, {
			scenario,
			matchesByName: params.matchesByName,
			templateLevels,
			pass: params.pass,
			sourceQuery,
			functionRef,
			instance,
			matchKey,
			decisionMappings,
			anchor: targetParent,
			removalBase,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
			namesFollow,
		})
		const reportInstance = await buildReportInstance(query, {
			instanceDiff,
			instance,
			sourceQuery,
			sourceRef: functionRef,
		})
		reportInstances.push(reportInstance)
		const matches = await describeKeyPassMatches(query, {
			keyPairings: instanceDiff.keyPairings,
			placedFor: instance,
		})
		matchChoices.push(...matches)
	}
	const report = assembleReport({ instances: reportInstances, templateRoots: reportInstances })
	report.mappings = [...report.mappings, ...rootMatches, ...matchChoices]
	return report
}

/** Report the elements of the project carrying the function's uuid where each sits, as {@link reportFsd} from its parent. */
async function reportWhereKept(
	query: Core.Query<Config>,
	context: { params: Parameters<typeof reportFsd>[1]; elements: readonly AnyTrackedRecord[] },
): Promise<DiffReport> {
	const { params, elements } = context
	const reportInstances: ReportInstance[] = []
	const mappings: ReportMapping[] = []
	for (const element of elements) {
		if (!element.parent) continue
		const where = await reportFsd(query, {
			...params,
			targetParent: toRef(element.parent) as Scl.Ref<Scl.ElementsOf>,
			scope: scopeOfInstance({ record: element }),
			placesFresh: false,
			resolvePlacement: false,
		})
		reportInstances.push(...where.instances)
		mappings.push(...where.mappings)
	}
	const report = assembleReport({ instances: reportInstances, templateRoots: reportInstances })
	report.mappings = [...report.mappings, ...mappings]
	return report
}

/**
 * What a function placed on its own carries, scoped (`scopeFunctionCarried`) with the levels of the template above it
 * that land on a level of the project: those of the structure where it lands, and the ones its placement adds — as its
 * apply reads them once the levels are written.
 */
async function scopeFunctionPlacedAlone(
	query: Core.Query<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		functionRef: SourceFunctionRef
		landing: Scl.Ref<Scl.ElementsOf>
		placementLevels: readonly PlacementLevel[]
	},
): Promise<CarriedScoping> {
	const { sourceQuery, functionRef } = params
	const structure = await resolveTargetStructure(query, params.landing)
	const landedTags = new Set<string>(
		params.placementLevels.map(function tagOf(level) {
			return level.sourceRef.tagName
		}),
	)
	for (const tagName of Object.keys(structure)) landedTags.add(tagName)
	const landedLevels = await resolveLandedLevels(sourceQuery, {
		primaryRef: functionRef,
		landsOn: function landsWhereItLands(level) {
			return landedTags.has(level.tagName)
		},
	})
	return scopeFunctionCarried(sourceQuery, { functionRef, landedLevels })
}
