import { copyMappingScope } from './copy-mapping-scope'
import { planCopyReferences } from './plan-copy-references'
import { droppedFamilies } from './plan-copy-references'
import { planCopyUnbinds } from './plan-copy-unbinds'
import { readCopySource } from './read-copy-source'
import { readCopyTrees } from './read-copy-trees'
import { resolveSourceLanding } from './resolve-copy-landing'
import { writeCopyReferences } from './write-copy-references'
import { writeCopyUnbinds } from './write-copy-unbinds'

import { placeUniquely } from '@/v2019C1/extensions/lifecycle/constraints'
import { readSatelliteIndex } from '@/v2019C1/extensions/lifecycle/cross-cutting/applied-satellites'
import { cloneAppliedSatellites } from '@/v2019C1/extensions/lifecycle/cross-cutting/clone-applied-satellites'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { resolveContributionScope } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import { collisionOverrides } from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { nameCreatedSharedElements } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/name-created-shared-elements'
import { resolveTargetStructure } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/resolve-target-structure'
import {
	cloneApplicationContent,
	resolveRoleMappings,
} from '@/v2019C1/extensions/lifecycle/layers/application'
import {
	cloneFunctionCategories,
	joinFunctionRoles,
	resolveCategoryMappings,
} from '@/v2019C1/extensions/lifecycle/layers/function'
import {
	landGroundedTerminals,
	assertPlacementDecided,
	landLevelsByTag,
	placeLevelsOnStructure,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'

import type { ApplyBayCopyParams } from './apply-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type {
	AppliedInstance,
	AppliedInstances,
} from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { TargetStructure } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/**
 * Write the copy of a Bay the report lists, in one pass: the Bay and everything it holds under the anchor (one `deep`),
 * each Function it holds with its categories and roles, the variables applying to them, a new identity on all of it, its
 * LNodes released, the references leaving it as decided, then the names the constraints ask for. Writes no provenance: a
 * copy names no file it is placed from.
 */
export async function applyBayCopy(
	tx: Core.Transaction<Config>,
	params: ApplyBayCopyParams,
): Promise<AppliedInstances> {
	const { sourceQuery, scope, anchor, report, decisions, decisionMappings } = params
	const { bayRef, outsideFunctionRefs } = scope
	const policy = scenarioPolicy({ scenario: 'copy' })
	const copySource = await readCopySource({ query: tx, sourceQuery, scenario: 'copy' })
	if (!copySource)
		throw new Error('copy: the source of a copy is the document it writes or another one')
	const sameDocument = copySource === 'same-document'
	const structure = await resolveTargetStructure(tx, anchor)
	const landings = await landLevelsByTag(sourceQuery, { structure })
	// the functions the Applications of the Bay compose outside it land where the row of their level says
	const landing = await resolveSourceLanding({
		reader: tx,
		sourceQuery,
		primaryRefs: [bayRef, ...outsideFunctionRefs],
		standIns: [bayRef],
		anchor: anchor as Scl.Ref<TopologyStructuralTag>,
		decisionMappings,
	})
	assertPlacementDecided({ placementLevels: landing.levels, operation: 'apply (ssd, copy)' })
	const copy = sameDocument
		? copyMappingScope({
				rootIds: [bayRef.id, ...outsideFunctionRefs.map((ref) => ref.id)],
				anchor,
				functionLandings: landing.functionLandings,
			})
		: undefined
	const categoryMappings = await resolveCategoryMappings(tx, {
		sourceQuery,
		decisionMappings,
		matchKey: policy.matchKey,
		landings,
		copy,
	})
	const index = await readSatelliteIndex(sourceQuery)
	// the Applications are placed with the functions they compose as the asd copy places them, never with the Bay: the Bay
	// is written without them, the functions it holds that no Application composes (the standalone ones) stay with it
	const composedIds = new Set(scope.composedFunctionRefs.map((ref) => ref.id))
	const standalone = scope.heldFunctionRefs.filter((ref) => !composedIds.has(ref.id))
	const leftToApplications = new Set([
		...scope.applications.map((ref) => ref.id),
		...scope.heldFunctionRefs.filter((ref) => composedIds.has(ref.id)).map((ref) => ref.id),
	])
	// where the roles the Applications name land, resolved before anything is written, as the report reads them
	const roleMappings = await resolveRoleMappings(tx, {
		sourceQuery,
		applicationRefs: [...scope.applications],
		decisionMappings,
		matchKey: policy.matchKey,
		landings,
		copy,
	})
	const bay = await deep(tx, {
		sourceQuery,
		ref: bayRef,
		targetParent: anchor,
		withTypes: { keepNameFrom: params.keepNameTypesFrom },
		leaveOut: leftToApplications,
	})
	const bayMapping = bay.cloneMappings.find((mapping) => mapping.source.id === bayRef.id)
	if (!bayMapping) throw new Error(`copy: cloned Bay not found for ${bayRef.id}`)

	// what the copy brings of its level goes with the copy: a category or a role it creates (the target holds none to
	// join) is written under the copied Bay, which stands for the VoltageLevel of what it holds
	const copiedStructure = await resolveTargetStructure(tx, bayMapping.target)
	const categoryStructure = {
		...copiedStructure,
		VoltageLevel: copiedStructure.Bay,
	} as TargetStructure
	const copyScope = await resolveContributionScope(sourceQuery, {
		roots: [bayRef, ...outsideFunctionRefs],
	})
	const placedCategories = new Map<string, Scl.Ref<'FunctionCategory'>>()
	const placedByApplications = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	const applicationMappings: Scl.CloneMapping[] = []
	const redirectMappings: RedirectMapping[] = []
	const applications: AppliedInstance<'Application'>[] = []
	for (const applicationRef of scope.applications) {
		const content = await cloneApplicationContent(tx, {
			sourceQuery,
			applicationRef,
			structure: categoryStructure,
			keepNameTypesFrom: params.keepNameTypesFrom,
			decisionMappings,
			matchKey: policy.matchKey,
			scope: copyScope,
			index,
			roles: roleMappings.get(applicationRef.id) ?? [],
			categoryMappings,
			placedCategories,
			alreadyPlaced: placedByApplications,
			copy: {
				placeUnder: bayMapping.target as Scl.Ref<TopologyStructuralTag>,
				functionLandings: landing.functionLandings,
				sameDocument,
			},
		})
		applicationMappings.push(...content.cloneMappings)
		redirectMappings.push(...content.redirectMappings)
		for (const mapping of content.cloneMappings) {
			if (mapping.source.id) placedByApplications.set(mapping.source.id, mapping.target)
		}
		const placed = placedByApplications.get(applicationRef.id)
		if (placed) applications.push({ ref: placed as Scl.Ref<'Application'>, placement: 'placed' })
	}
	// each function composed outside the Bay is named under the level its row lands it
	const outsidePlaced = outsideFunctionRefs.flatMap(function placedOf(ref) {
		const target = placedByApplications.get(ref.id)
		return target ? [{ ref, target, parent: landing.functionLandings.get(ref.id) ?? anchor }] : []
	})

	// each function the Bay holds that no Application composes keeps the categories classifying it and joins the roles
	// allocating it, as a function copied alone does
	const categoryMappingsWritten: Scl.CloneMapping[] = []
	const joined: Scl.CloneMapping[] = []
	for (const functionRef of standalone) {
		const categories = await cloneFunctionCategories(tx, {
			sourceQuery,
			functionRef,
			structure: categoryStructure,
			categoryMappings,
			matchKey: policy.matchKey,
			sourceIsProject: true,
			placedCategories,
		})
		categoryMappingsWritten.push(...categories.cloneMappings)
		redirectMappings.push(...categories.redirectMappings)
		const functionScope = await resolveContributionScope(sourceQuery, { roots: [functionRef] })
		const roles = await joinFunctionRoles(tx, {
			sourceQuery,
			functionRef,
			scope: functionScope,
			matchKey: policy.matchKey,
			decisionMappings,
			copy,
			sameDocument,
			landings,
		})
		joined.push(...roles.cloneMappings)
		redirectMappings.push(...roles.redirectMappings)
	}
	const bayScope = await resolveContributionScope(sourceQuery, { roots: [bayRef] })
	const applied = await cloneAppliedSatellites(tx, {
		sourceQuery,
		primaryRef: bayRef,
		structure,
		bumpsCollisions: policy.bumpsCollisions,
		scope: bayScope,
		index,
		sourceIsProject: true,
		sameDocument,
	})
	const allMappings = [
		...bay.cloneMappings,
		...applicationMappings,
		...categoryMappingsWritten,
		...joined,
		...applied.cloneMappings,
	]
	await finalizeClonedIdentity(tx, {
		cloneMappings: allMappings,
		mode: policy.placementIdentity,
		redirectMappings,
	})
	// the LNodes of the copy are released from the IED that does not travel with it, as the report lists
	const trees = await readCopyTrees(sourceQuery, { refs: [bayRef, ...outsideFunctionRefs] })
	await writeCopyUnbinds(tx, { unbinds: planCopyUnbinds({ trees }), cloneMappings: allMappings })
	// the references leaving the copy, as decided
	const dropped = droppedFamilies({ groups: allGroups(report), decisions })
	let removed: ReadonlySet<string> = new Set()
	if (!sameDocument || dropped.size > 0) {
		const plan = await planCopyReferences({
			roots: [bayRef, ...outsideFunctionRefs],
			sourceQuery,
			destinationQuery: tx,
			copySource,
			dropped,
		})
		removed = (await writeCopyReferences(tx, { plan, cloneMappings: allMappings })).removed
	}
	const placedMappings = allMappings.filter((mapping) => !removed.has(mapping.source.id ?? ''))
	async function categoryPlacementStructure(): Promise<TargetStructure> {
		return categoryStructure
	}
	await nameCreatedSharedElements(tx, {
		sourceQuery,
		cloneMappings: [...categoryMappingsWritten, ...applicationMappings],
		resolveStructure: categoryPlacementStructure,
		decisionMappings,
	})
	// each root is named as its group says (a name the consumer typed, or the key the engine numbers), the Bay last
	const overridesOf = decisions
		? collisionOverrides({ groups: allGroups(report), decisions })
		: undefined
	for (const { ref, target, parent } of outsidePlaced) {
		await placeUniquely(tx, { ref: target, parentRef: parent, overrides: overridesOf?.get(ref.id) })
	}
	await placeUniquely(tx, {
		ref: bayMapping.target,
		parentRef: anchor,
		overrides: overridesOf?.get(bayRef.id),
	})
	// a terminal on the predefined grounded node names the grounded node of the level it is copied to: the copied Bay, once
	// it is named, and the levels above it as the anchor holds them
	const placedLevels = await placeLevelsOnStructure(sourceQuery, { structure })
	placedLevels.set(bayRef.id, bayMapping.target)
	await landGroundedTerminals(tx, { sourceQuery, cloneMappings: placedMappings, placedLevels })
	// every instance of the report (the Bay and each function placed outside it) tells what it became
	const added = sourceToTargetMap(placedMappings)
	for (const instance of report.instances) annotateInstance({ reportInstance: instance, added })
	// the functions the copy placed, wherever they sit
	const functions = [...scope.heldFunctionRefs, ...outsideFunctionRefs]
	const placedFunctions = new Map<string, AppliedInstance<'Function'>>()
	for (const ref of functions) {
		const target = added.get(ref.id)
		if (target)
			placedFunctions.set(ref.id, { ref: target as Scl.Ref<'Function'>, placement: 'placed' })
	}
	return { verb: 'ssd', applications, functions: [...placedFunctions.values()], ieds: [] }
}
