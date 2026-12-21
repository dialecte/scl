import { cloneIedCopies, settleIedCopies } from './apply-ied-copy'
import { copyMappingScope } from './copy-mapping-scope'
import { describeIedCopies } from './describe-ied-copy'
import { planCopyReferences } from './plan-copy-references'
import { droppedFamilies } from './plan-copy-references'
import { planCopyUnbinds } from './plan-copy-unbinds'
import { readCopySource } from './read-copy-source'
import { readCopyTrees } from './read-copy-trees'
import { landOutsideFunctions, resolveSourceLanding } from './resolve-copy-landing'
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
import {
	acceptedRefIds,
	collisionOverrides,
	firstTimeGroups,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readDiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy'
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
	claimPlacedIedNames,
	resolveIedCollisions,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import {
	landGroundedTerminals,
	assertPlacementDecided,
	landLevelsByTag,
	placeLevelsOnStructure,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'

import type { ApplyBayCopyParams } from './apply-bay-copy.types'
import type { CopySource } from './copy.types'
import type { IedCopyDescription } from './describe-ied-copy.types'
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
	// a function of a level without a row lands on the anchor, never under the Bay copy the Applications are placed under
	const functionLandings = landOutsideFunctions({
		functionLandings: landing.functionLandings,
		outsideFunctionRefs,
		anchor: anchor as Scl.Ref<TopologyStructuralTag>,
	})
	const copy = sameDocument
		? copyMappingScope({
				rootIds: [bayRef.id, ...outsideFunctionRefs.map((ref) => ref.id)],
				anchor,
				functionLandings,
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
	// read before the Bay is written: a same-document copy reads the section the copy is about to land in
	const ieds = await describeCarriedIeds(tx, { params, copySource })
	const bay = await deep(tx, {
		sourceQuery,
		ref: bayRef,
		targetParent: anchor,
		withTypes: { keepNameFrom: params.resolution?.keepNameTypesFrom },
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
			keepNameTypesFrom: params.resolution?.keepNameTypesFrom,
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
				functionLandings,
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
		return target ? [{ ref, target, parent: functionLandings.get(ref.id) ?? anchor }] : []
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
	// the IEDs the consumer picked travel with the Bay: written as one set, their LNodes of the copy stay bound
	const iedCopies = ieds
		? await cloneIedCopies(tx, {
				sourceQuery,
				anchor: ieds.anchor,
				copySource,
				refs: ieds.refs,
				descriptions: ieds.descriptions,
				keepNameTypesFrom: params.resolution?.keepNameTypesFrom,
				placeholderLineages: params.placeholderLineages,
			})
		: undefined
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
		...(iedCopies?.cloneMappings ?? []),
	]
	await finalizeClonedIdentity(tx, {
		cloneMappings: allMappings,
		mode: policy.placementIdentity,
		redirectMappings: [...redirectMappings, ...(iedCopies?.redirectMappings ?? [])],
	})
	// the LNodes of the copy are released from the IED that does not travel with it, as the report lists
	const trees = await readCopyTrees(sourceQuery, { refs: [bayRef, ...outsideFunctionRefs] })
	const travellingIeds = new Set(ieds?.names ?? [])
	await writeCopyUnbinds(tx, {
		unbinds: planCopyUnbinds({ trees, travellingIeds }),
		cloneMappings: allMappings,
	})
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
	if (iedCopies && ieds) {
		await settleIedCopies(tx, {
			sourceQuery,
			copies: iedCopies.copies,
			descriptions: ieds.descriptions,
			decisions: decisions ?? new Map(),
			cloneMappings: allMappings,
		})
	}
	// every instance of the report (the Bay, each function placed outside it and each IED) tells what it became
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
	return {
		verb: 'ssd',
		applications,
		functions: [...placedFunctions.values()],
		ieds: (iedCopies?.copies ?? []).map((copy) => ({
			ref: copy.placed,
			placement: 'placed' as const,
		})),
	}
}

/**
 * What the IEDs a Bay copy carries are written from, read before anything is written: the project root they land under,
 * the IEDs the consumer left in (a group it skipped is not copied) with the names they take, and their descriptions.
 * `undefined` when none travels.
 */
async function describeCarriedIeds(
	tx: Core.Transaction<Config>,
	params: { params: ApplyBayCopyParams; copySource: CopySource },
): Promise<
	| {
			anchor: Scl.Ref<'SCL'>
			refs: Scl.Ref<'IED'>[]
			names: string[]
			descriptions: IedCopyDescription[]
	  }
	| undefined
> {
	const { sourceQuery, scope, report, decisions } = params.params
	const { copySource } = params
	const groups = firstTimeGroups(report, {})
	const accepted = decisions
		? acceptedRefIds({ groups, decisions }).sourceIds
		: new Set(scope.copiedIeds.map(({ ref }) => ref.id))
	const picked = scope.copiedIeds.filter(({ ref }) => accepted.has(ref.id))
	if (picked.length === 0) return undefined
	const root = await tx.getRoot()
	const anchor = { tagName: 'SCL', id: root.id } as Scl.Ref<'SCL'>
	const policy = scenarioPolicy({ scenario: 'copy' })
	const overrides = decisions ? collisionOverrides({ groups, decisions }) : undefined
	const claims = await claimPlacedIedNames(tx, {
		sourceQuery,
		anchor,
		ieds: picked.map(({ ref }) => ({ iedRef: ref, chosen: overrides?.get(ref.id)?.name })),
		collisions: resolveIedCollisions({
			collisions: undefined,
			placementIdentity: policy.placementIdentity,
		}),
	})
	const refs = picked.map(({ ref }) => ref)
	const descriptions = await describeIedCopies(tx, {
		sourceQuery,
		copySource,
		refs,
		claims,
		anchor,
		decisions,
		diffPolicy: readDiffPolicy({ resolution: params.params.resolution, copySource }),
		placeholderLineages: params.params.placeholderLineages,
	})
	return { anchor, refs, names: picked.map(({ name }) => name), descriptions }
}
