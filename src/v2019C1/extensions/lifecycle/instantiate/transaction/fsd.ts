import { nameCreatedSharedElements } from './name-created-shared-elements'
import { resolveTargetStructure } from './resolve-target-structure'

import { throwDialecteError } from '@dialecte/core'

import { placeUniquely } from '@/v2019C1/extensions/lifecycle/constraints'
import {
	copyMappingScope,
	planCopyUnbinds,
	readCopyTrees,
	planCopyReferences,
	readCopySource,
	writeCopyReferences,
	writeCopyUnbinds,
} from '@/v2019C1/extensions/lifecycle/copy'
import { NO_LEVEL_LANDED } from '@/v2019C1/extensions/lifecycle/copy/copy.constants'
import { readSatelliteIndex } from '@/v2019C1/extensions/lifecycle/cross-cutting/applied-satellites'
import { scopeFunctionCarried } from '@/v2019C1/extensions/lifecycle/cross-cutting/carried-satellites'
import { cloneAppliedSatellites } from '@/v2019C1/extensions/lifecycle/cross-cutting/clone-applied-satellites'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { resolveContributionScope } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope'
import { instanceTagOf } from '@/v2019C1/extensions/lifecycle/engine/instance-tag'
import {
	cloneFunctionCategories,
	joinFunctionRoles,
	placedFunctionTag,
	resolveCategoryMappings,
} from '@/v2019C1/extensions/lifecycle/layers/function'
import {
	landGroundedTerminals,
	landLevelsByTag,
	landOnStructure,
	landPrimaries,
	placeLevelsOnStructure,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction'

import type { FsdParams, FsdResult, PlaceFunctionParams } from './fsd.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { TargetStructure } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/**
 * Instantiate the Function carried by an FSD into a target document.
 *
 * Clones the function subtree together with its type closure under
 * `targetParent` (`transplant.deep`), then writes the identity the scenario places with: a new instance stamps
 * lineage (`identity.writeIdentity`) so each cloned element records its FSD counterpart as its `templateUuid`
 * while receiving a fresh `uuid`; a fork keeps the file's uuids.
 *
 * The placed root is the tag of its family the definition admits under the target parent: retagged to `SubFunction`
 * under a `Function`/`SubFunction` (schema: a function nested in a function is a subfunction), to `Function` for a
 * `SubFunction` copied under a level — the inverse of the promotion applied on extraction.
 *
 * The clone's uuid references are repointed by `reference.applyUuidRemap` over the
 * combined mappings. The instantiation provenance link (`FunctionSclRef` -> `SclFileReference` back to
 * the FSD) is written on the cloned root by `reference.writeProvenance`; a consumer applies
 * its own policy (naming, application assignment) through the hooks it registers, not here.
 *
 * Returns the instantiated root ref (retagged if applicable) and the clone mappings of
 * everything the operation cloned, so a consumer can drive follow-up rules
 * against the fresh instance without re-querying by templateUuid.
 *
 * @intent instantiate an FSD into a project, add a Function from a template under a Bay or Function, place a function template
 */
export async function fsd(tx: Core.Transaction<Config>, params: FsdParams): Promise<FsdResult> {
	return placeFunction(tx, params)
}

/** Place a function as {@link fsd} does, with what the update verb adds: the references a copy drops. */
export async function placeFunction(
	tx: Core.Transaction<Config>,
	params: PlaceFunctionParams,
): Promise<FsdResult> {
	const { sourceQuery, functionRef, overrides, keepNameTypesFrom } = params
	const policy = scenarioPolicy({ scenario: params.scenario ?? 'instantiate' })
	// a copy, and what it reads: inside one document the shared elements it is classified by are the project's own
	const copySource = await readCopySource({
		query: tx,
		sourceQuery,
		scenario: params.scenario,
	})
	const sourceIsProject = copySource !== undefined
	const sameDocument = copySource === 'same-document'

	// where the function lands: where the consumer started, or — started above the level the
	// function was made for — on the level its template says, the missing levels created
	const landing = params.resolvePlacement
		? await landOnTemplateLevel(tx, { ...params, matchKey: policy.matchKey })
		: { targetParent: params.targetParent, cloneMappings: [], redirectMappings: [] }
	const { targetParent } = landing
	// where the template's categories land, resolved before the function is written: a category is found by name only
	// where its level lands
	const structure = await resolveTargetStructure(tx, targetParent)
	const landings = await landLevelsByTag(sourceQuery, { structure })
	// a copy inside one document reuses as its own a category or role held by a level it lands inside
	const copy = sameDocument
		? copyMappingScope({ rootIds: [functionRef.id ?? ''], anchor: targetParent })
		: undefined
	const categoryMappings = await resolveCategoryMappings(tx, {
		sourceQuery,
		decisionMappings: params.decisionMappings,
		matchKey: policy.matchKey,
		landings,
		copy,
	})

	// The root is placed as the tag of its family the definition admits under its parent (a function under a function is,
	// per schema, a SubFunction; a SubFunction under a level, a Function): retagged from the tag the clone holds.
	const heldTag = instanceTagOf(functionRef.tagName)
	const placedTag = placedFunctionTag(targetParent)
	const retagRoot =
		heldTag === placedTag
			? undefined
			: ({ from: heldTag as Scl.ElementsOf, to: placedTag } as const)

	// the satellites of the template, read once for the placement
	const index = await readSatelliteIndex(sourceQuery)
	// what the function holds naming what it does not place (a node no file of it holds, another function) is not
	// written, nor a variable it holds left applying to nothing: the report tells of each reference
	// the levels of the template above it land on the levels of the structure: a reference to one names it; a copy
	// names the levels it names, where they are
	const landed =
		policy.placement === 'template-levels'
			? await landOnStructure(sourceQuery, { primaryRef: functionRef, structure })
			: NO_LEVEL_LANDED
	// a copy writes what it carries (the references leaving it are kept or dropped per family and class, see
	// `planCopyReferences`); a placement from a file scopes them out
	const carried = sourceIsProject
		? undefined
		: await scopeFunctionCarried(sourceQuery, { functionRef, landedLevels: landed.levels, index })
	const { cloneMappings: functionMappings } = await deep(tx, {
		sourceQuery,
		ref: functionRef,
		targetParent,
		retagRoot,
		withTypes: { keepNameFrom: keepNameTypesFrom },
		leaveOut: carried?.leaveOut,
	})

	// An FSD also carries the FunctionCategory classification that references the
	// function; clone it at its structural level in the target project. The target
	// structure is resolved from `targetParent` (Bay / VoltageLevel / Substation).
	const { cloneMappings: categoryCloneMappings, redirectMappings } = await cloneFunctionCategories(
		tx,
		{
			sourceQuery,
			functionRef,
			structure,
			categoryMappings,
			matchKey: policy.matchKey,
			sourceIsProject,
		},
	)

	// what the references of its satellites may name: the function placed
	const scope = await resolveContributionScope(sourceQuery, { roots: [functionRef] })
	// a copy joins the roles the original is allocated to, one reference naming it added to each
	const roles = sourceIsProject
		? await joinFunctionRoles(tx, {
				sourceQuery,
				functionRef,
				scope,
				matchKey: policy.matchKey,
				decisionMappings: params.decisionMappings,
				copy,
				sameDocument,
				landings,
			})
		: { cloneMappings: [], redirectMappings: [] }

	// external cross-cutting satellites (Variable / BehaviorDescription) that apply
	// to any element in the function subtree also travel with it, one of each per instance
	const applied = await cloneAppliedSatellites(tx, {
		sourceQuery,
		primaryRef: functionRef,
		structure,
		bumpsCollisions: policy.bumpsCollisions,
		scope,
		index,
		sourceIsProject,
		sameDocument,
	})

	const allMappings = [
		...landing.cloneMappings,
		...functionMappings,
		...categoryCloneMappings,
		...roles.cloneMappings,
		...applied.cloneMappings,
	]

	// the identity the scenario places with: template lineage stamped onto a fresh instance and the cloned uuid
	// references (e.g. FunctionCatRef -> cloned Function) repointed onto the fresh uuids, or the file's uuids kept
	await finalizeClonedIdentity(tx, {
		cloneMappings: allMappings,
		mode: policy.placementIdentity,
		redirectMappings: [
			...landing.redirectMappings,
			...redirectMappings,
			...roles.redirectMappings,
			...landed.redirects,
		],
	})
	// a copy releases its LNodes from the IED that does not travel with it, as its report lists
	if (sourceIsProject) {
		const trees = await readCopyTrees(sourceQuery, { refs: [functionRef] })
		await writeCopyUnbinds(tx, {
			unbinds: planCopyUnbinds({ trees }),
			cloneMappings: allMappings,
		})
	}
	// a copy drops the references leaving it as decided, each in its family's shape, before anything reads the mappings of
	// what it wrote: inside one document only the groups the consumer skipped, from another one also what names nothing;
	// what it removed leaves the mappings, which name only what the placement wrote
	let removed: ReadonlySet<string> = new Set()
	if (copySource && (copySource === 'other-document' || params.droppedReferences?.size)) {
		const plan = await planCopyReferences({
			roots: [functionRef],
			sourceQuery,
			destinationQuery: tx,
			copySource,
			dropped: params.droppedReferences,
		})
		const written = await writeCopyReferences(tx, { plan, cloneMappings: allMappings })
		removed = written.removed
	}
	const placedMappings = allMappings.filter((mapping) => !removed.has(mapping.source.id ?? ''))

	// a shared element created here (no project element to map onto) is named at its structural level
	async function placementStructure(): Promise<TargetStructure> {
		return structure
	}
	await nameCreatedSharedElements(tx, {
		sourceQuery,
		cloneMappings: categoryCloneMappings,
		resolveStructure: placementStructure,
		decisionMappings: params.decisionMappings,
	})
	// a terminal of the function's equipment on the predefined grounded node names the grounded node of its level as placed
	const placedLevels = await placeLevelsOnStructure(sourceQuery, { structure })
	await landGroundedTerminals(tx, { sourceQuery, cloneMappings: placedMappings, placedLevels })

	const rootMapping = functionMappings.find((mapping) => mapping.source.id === functionRef.id)
	if (!rootMapping) {
		throwDialecteError('ELEMENT_NOT_FOUND', {
			detail: `instantiate.fsd: cloned root not found for ${functionRef.tagName}#${functionRef.id}`,
			ref: functionRef,
		})
	}

	// The placed root is a Function or a SubFunction, whichever the parent admits — keep that union visible to callers.
	const instantiatedRef = rootMapping.target as Scl.Ref<'Function'> | Scl.Ref<'SubFunction'>

	// validate the placed function against its parent context; apply any user edits
	// then auto-resolve a name collision among siblings (schema constraint)
	if (policy.bumpsCollisions) {
		await placeUniquely(tx, {
			ref: instantiatedRef,
			parentRef: targetParent,
			overrides: overrides?.get(functionRef.id),
		})
	}
	// a function placed as part of a larger template carries that template's provenance, not its own
	if (policy.writesProvenance && !params.partOfTemplate) {
		await writeProvenance(tx, {
			sourceQuery,
			target: { anchor: 'function', root: instantiatedRef },
		})
	}

	return { functionRef: instantiatedRef, cloneMappings: placedMappings }
}

/**
 * Resolve where an FSD's function lands. Started at or below the level it was made for, it lands
 * where the consumer started. Started above it, it lands on the level its template says
 * ({@link landPrimaries}).
 */
async function landOnTemplateLevel(
	tx: Core.Transaction<Config>,
	params: FsdParams & { matchKey: MatchKey },
): Promise<{
	targetParent: Scl.Ref<Scl.ElementsOf>
	cloneMappings: Scl.CloneMapping[]
	redirectMappings: RedirectMapping[]
}> {
	const { sourceQuery, functionRef, targetParent, decisionMappings } = params

	const landing = await landPrimaries(tx, {
		sourceQuery,
		primaryRefs: [functionRef],
		anchor: targetParent,
		decisionMappings,
		operation: 'instantiate.fsd',
		matchKey: params.matchKey,
	})
	if (!landing) return { targetParent, cloneMappings: [], redirectMappings: [] }

	return {
		targetParent: landing.frameIndex.get(landing.deepestLevelId) ?? targetParent,
		cloneMappings: landing.cloneMappings,
		redirectMappings: landing.redirectMappings,
	}
}
