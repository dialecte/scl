import { assertNoFunctionLeftOut } from './assert-no-function-left-out'
import { isBayCopyInput } from './bay-copy-input'
import {
	COPY_SOURCE_ACCEPTED_FILE_TYPES,
	COPY_TARGET_REFUSED_FILE_TYPES,
} from './copy-ied.constants'
import { COPY_ROOT_TAGS_BY_VERB } from './copy.constants'
import { readBayCopyScope } from './plan-bay-copy'
import { readCopyFileType } from './read-copy-file-type'
import { readCopySource } from './read-copy-source'
import { readCopyLevels } from './resolve-copy-landing'

import { throwDialecteError } from '@dialecte/core'
import { invariant } from '@dialecte/core/utils'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { FSD_PLACEABLE_ROOT_TAGS } from '@/v2019C1/extensions/lifecycle/contract.constants'
import { collisionOverrides } from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { findComposedFunctionRefs } from '@/v2019C1/extensions/lifecycle/instance/composed-functions'
import { applicationPrimaryRefs } from '@/v2019C1/extensions/lifecycle/layers/application'
import { placedFunctionTag } from '@/v2019C1/extensions/lifecycle/layers/function/placed-function-tag'
import { resolveFunctionSatellites } from '@/v2019C1/extensions/lifecycle/layers/function/satellites'
import {
	claimPlacedIedNames,
	resolveIedCollisions,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { copyCreatesNone } from '@/v2019C1/extensions/lifecycle/mapping/mapping-creation'
import { COPY_CREATES_NONE } from '@/v2019C1/extensions/lifecycle/mapping/mapping-creation.constants'
import { throwRefusal } from '@/v2019C1/extensions/lifecycle/refusal'
import { isTopologyLevel } from '@/v2019C1/helpers'

import type { AssertCopyFitsParams, BayCopyInput, RootOutsideCopyParams } from './copy.types'
import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { SourceFunctionRef } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type * as Core from '@dialecte/core'

/**
 * Refuse, before anything is read beyond the copied root, a copy the report and the apply do not offer, with
 * `OPTION_NOT_AVAILABLE`: one made with another verb than `fsd`, `asd` or `ied` (`meta: { option: 'scenario', value: 'copy' }`)
 * — read from the document it is pasted into or from another one of the project alike; a root other than a function (a
 * Function or a SubFunction, fsd), an Application (asd) or an IED (ied); outside a copy, a SubFunction root (`{ option: 'ref', value: <its tag> }`); an application merged onto the functions it
 * composes (`{ option: 'sharedFunctions', value: 'merge' }`); from another document, an application leaving out a function
 * it composes (`{ option: 'leave-out', value: 'Function', sourceId }`, see `assertNoFunctionLeftOut`); a copied function's role to be created in place of the one
 * it joins (`{ option: 'mappings', value: 'create', sourceId }`); an IED pasted into a device file (ICD, IID or CID: each
 * holds one IED) or an ISD, `{ option: 'target', value: <type> }`, or read from any document but an SCD or an SSD (placed
 * with instantiate or fork), `{ option: 'source', value: <type> }`. An IED copy asked to refuse a taken name, applied, is refused with
 * `IED_NAME_TAKEN` before anything is written.
 * A parent the definition does not let the copy sit under is refused with `INVALID_PARENT_CHILD`; a choice for a level
 * row the paste cannot honour as `assertLevelChoicesFit` says. Nothing for another scenario.
 */
export async function assertCopyFits(
	params: AssertCopyFitsParams,
): Promise<BayCopyScope | undefined> {
	const { query, target } = params
	if (target.scenario !== 'copy') {
		assertRootOutsideCopy(target)
		return undefined
	}
	const operation = `lifecycle (${target.verb}, copy)`
	const notACopy = { option: 'scenario', value: 'copy' }
	if (
		target.verb !== 'fsd' &&
		target.verb !== 'asd' &&
		target.verb !== 'ied' &&
		target.verb !== 'ssd'
	) {
		return throwRefusal({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'copy-not-offered',
			meta: notACopy,
			detail: `${operation}: a copy is offered for a function (fsd), an Application (asd), a Bay (ssd) and an IED (ied) only`,
		})
	}
	const rootTags: readonly string[] = COPY_ROOT_TAGS_BY_VERB[target.verb]
	if (!rootTags.includes(target.ref.tagName)) return refuseCopyRoot({ target, operation, rootTags })
	if (target.verb === 'ied') {
		await assertIedCopyFits({ query, target, operation })
		return undefined
	}
	if (target.verb === 'ssd') {
		// the root is a Bay: any other root is refused above, the guard narrows the target the Bay copy reads
		if (!isBayCopyInput(target)) {
			return refuseCopyRoot({ target, operation, rootTags: COPY_ROOT_TAGS_BY_VERB.ssd })
		}
		return assertBayCopyFits({ query, target, operation })
	}
	assertParentAdmits({
		anchor: target.anchor,
		tagName: placedFunctionTag(target.anchor),
		operation,
	})
	if (target.verb === 'fsd') {
		await assertNoRoleCreated({
			sourceQuery: target.sourceQuery,
			functionRef: target.ref,
			decisionMappings: target.resolution?.mappings,
			operation,
		})
		return
	}
	// an application and the functions it composes are pasted under a level of the topology
	if (!isTopologyLevel(target.anchor.tagName)) {
		return throwDialecteError('INVALID_PARENT_CHILD', {
			meta: { parent: target.anchor.tagName, child: 'Application' },
			detail: `${operation}: an application and its functions are pasted under a Substation, a VoltageLevel or a Bay, not a ${target.anchor.tagName}`,
		})
	}
	if (target.resolution?.sharedFunctions === 'merge') {
		return throwRefusal({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'copy-not-offered',
			meta: { option: 'sharedFunctions', value: 'merge' },
			detail: `${operation}: a copy composes copies of its functions, it never stands on the originals`,
		})
	}
	// from another document, a function left out would leave what the copy names of it naming nothing
	const copySource = await readCopySource({
		query,
		sourceQuery: target.sourceQuery,
		scenario: target.scenario,
	})
	const checksLeftOut = copySource === 'other-document' && target.report !== undefined
	// what the checks below read is read only when one of them runs
	if (!checksLeftOut && (target.resolution?.mappings?.size ?? 0) === 0) return undefined
	const composedRefs = await findComposedFunctionRefs(target.sourceQuery, target.ref)
	if (checksLeftOut && target.report) {
		assertNoFunctionLeftOut({
			functionRefs: composedRefs,
			report: target.report,
			decisions: target.resolution?.decisions,
			operation,
		})
	}
	await assertLevelChoicesFit({
		query,
		sourceQuery: target.sourceQuery,
		primaryRefs: applicationPrimaryRefs({ applicationRef: target.ref, functionRefs: composedRefs }),
		verb: 'asd',
		anchor: target.anchor,
		mappings: target.resolution?.mappings,
		operation,
	})
	return undefined
}

/**
 * What an IED copy needs of the documents it reads and writes: the target is no device file (one IED each) and no ISD, the source
 * is an SCD or an SSD (the other types' IEDs are placed with instantiate or fork), the parent admits an IED. An
 * applied copy asked to refuse a taken name is refused before the decisions it waits for are read.
 */
async function assertIedCopyFits(params: {
	query: Core.Query<Config>
	target: AssertCopyFitsParams['target'] & { verb: 'ied' }
	operation: string
}): Promise<void> {
	const { query, target, operation } = params
	const targetType = await readCopyFileType(query)
	if (targetType && COPY_TARGET_REFUSED_FILE_TYPES.has(targetType)) {
		return throwRefusal({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'copy-not-offered',
			meta: { option: 'target', value: targetType },
			detail:
				targetType === 'ISD'
					? `${operation}: a copy is not pasted into an ISD, a project document takes it`
					: `${operation}: a document of type ${targetType} holds one IED, a copy is pasted into a project document`,
		})
	}
	const sourceType = await readCopyFileType(target.sourceQuery)
	// every extension an import accepts names a type: a document of unknown type cannot reach a copy
	invariant(sourceType, {
		key: 'ASSERTION_FAILED',
		detail: `${operation}: the source document has a file type`,
	})
	if (!COPY_SOURCE_ACCEPTED_FILE_TYPES.has(sourceType)) {
		return throwRefusal({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'copy-not-offered',
			meta: { option: 'source', value: sourceType },
			detail: `${operation}: a copy reads an SCD or an SSD, not a document of type ${sourceType}`,
		})
	}
	assertParentAdmits({ anchor: target.anchor, tagName: 'IED', operation })
	const collisions = resolveIedCollisions({
		collisions: target.collisions,
		placementIdentity: 'copy',
	})
	if (collisions !== 'refuse' || !target.report) return
	const { decisions = new Map() } = target.resolution ?? {}
	const chosen = collisionOverrides({ groups: allGroups(target.report), decisions }).get(
		target.ref.id ?? '',
	)?.name
	await claimPlacedIedNames(query, {
		sourceQuery: target.sourceQuery,
		anchor: target.anchor as Scl.Ref<'SCL'>,
		ieds: [{ iedRef: target.ref as Scl.Ref<'IED'>, chosen }],
		collisions,
	})
}

/** Refuse a root the verb's copy does not offer (`OPTION_NOT_AVAILABLE`, `copy-not-offered`, `{ option: 'ref', value: <tag> }`). */
function refuseCopyRoot(params: {
	target: AssertCopyFitsParams['target']
	operation: string
	rootTags: readonly string[]
}): never {
	const { target, operation, rootTags } = params
	return throwRefusal({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'copy-not-offered',
		meta: { option: 'ref', value: target.ref.tagName },
		detail: `${operation}: a ${target.ref.tagName} is no copy root, ${rootTags.join(' or ')} is`,
	})
}

/**
 * What a Bay copy needs of the documents it reads and writes and of what it is pasted under: the target is no device
 * file and no ISD, the source a project document (an SCD or an SSD), the parent a VoltageLevel (the definition's). From
 * another document the copy leaves out none of the functions its Applications compose outside the Bay, and a level row
 * is chosen as `assertLevelChoicesFit` says.
 */
async function assertBayCopyFits(params: {
	query: Core.Query<Config>
	target: AssertCopyFitsParams['target'] & BayCopyInput
	operation: string
}): Promise<BayCopyScope> {
	const { query, target, operation } = params
	assertParentAdmits({ anchor: target.anchor, tagName: 'Bay', operation })
	const targetType = await readCopyFileType(query)
	if (targetType && COPY_TARGET_REFUSED_FILE_TYPES.has(targetType)) {
		return throwRefusal({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'copy-not-offered',
			meta: { option: 'target', value: targetType },
			detail: `${operation}: a document of type ${targetType} takes no Bay copy, a project document does`,
		})
	}
	const sourceType = await readCopyFileType(target.sourceQuery)
	if (sourceType && !COPY_SOURCE_ACCEPTED_FILE_TYPES.has(sourceType)) {
		return throwRefusal({
			code: 'OPTION_NOT_AVAILABLE',
			reason: 'copy-not-offered',
			meta: { option: 'source', value: sourceType },
			detail: `${operation}: a copy reads an SCD or an SSD, not a document of type ${sourceType}`,
		})
	}
	const bayRef = target.ref
	const scope = await readBayCopyScope({
		sourceQuery: target.sourceQuery,
		bayRef,
		copiedIedRefs: target.copiedIeds,
	})
	const { outsideFunctionRefs } = scope
	const copySource = await readCopySource({
		query,
		sourceQuery: target.sourceQuery,
		scenario: target.scenario,
	})
	if (copySource === 'other-document' && target.report) {
		assertNoFunctionLeftOut({
			functionRefs: outsideFunctionRefs,
			report: target.report,
			decisions: target.resolution?.decisions,
			operation,
		})
	}
	await assertLevelChoicesFit({
		query,
		sourceQuery: target.sourceQuery,
		primaryRefs: [bayRef, ...outsideFunctionRefs],
		standIns: [bayRef],
		verb: 'ssd',
		anchor: target.anchor,
		mappings: target.resolution?.mappings,
		operation,
	})
	await assertNoFunctionRoleCreated({
		sourceQuery: target.sourceQuery,
		scope,
		decisionMappings: target.resolution?.mappings,
		operation,
	})
	return scope
}

/**
 * A function placed outside a copy is the Function (or FunctionTemplate) of a template: the other tags of the function
 * family are roots of a copy only (`OPTION_NOT_AVAILABLE { option: 'ref', value: <its tag> }`).
 */
export function assertRootOutsideCopy(target: RootOutsideCopyParams): void {
	if (target.verb !== 'fsd') return
	const placeable: readonly string[] = FSD_PLACEABLE_ROOT_TAGS
	if (placeable.includes(target.ref.tagName)) return
	return throwRefusal({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'copy-root-only',
		meta: { option: 'ref', value: target.ref.tagName },
		detail: `lifecycle (fsd): a ${target.ref.tagName} is the root of a copy only, a template places ${placeable.join(' or ')}`,
	})
}

/** Refuse a parent the definition does not let an element of the tag sit under. */
function assertParentAdmits(params: {
	anchor: Scl.Ref<Scl.ElementsOf>
	tagName: Scl.ElementsOf
	operation: string
}): void {
	const { anchor, tagName, operation } = params
	const children: readonly string[] = SCL_DIALECTE_CONFIG.children[anchor.tagName] ?? []
	if (children.includes(tagName)) return
	throwDialecteError('INVALID_PARENT_CHILD', {
		meta: { parent: anchor.tagName, child: tagName },
		detail: `${operation}: a ${tagName} cannot sit under a ${anchor.tagName}`,
	})
}

/**
 * Refuse a choice the consumer made for a level row of the copy (a level its functions sit on in the source) that the
 * paste cannot honour: a level created (`OPTION_NOT_AVAILABLE`: a copy creates no level); an element the document does
 * not hold, or one outside the anchor (`MAPPING_CHOICE_NOT_A_CANDIDATE`: a paste lands under what was picked); one that
 * cannot hold a function (`INVALID_PARENT_CHILD`). A choice for anything else is not read here.
 */
export async function assertLevelChoicesFit(params: {
	/** The document the copy is pasted into: where the chosen levels are. */
	query: Core.Query<Config>
	/** The document the copy reads: where its functions sit. */
	sourceQuery: Core.Query<Config>
	/** The elements the copy places (an application and its functions, a Bay and the functions outside it): the rows' levels. */
	primaryRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The primaries that only stand for their level (the Bay): see `readCopyLevels`. */
	standIns?: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The verb of the copy: what it creates is `COPY_CREATES_NONE` of it. */
	verb: 'asd' | 'ssd'
	anchor: Scl.Ref<Scl.ElementsOf>
	mappings: DecisionMappings | undefined
	operation: string
}): Promise<void> {
	const {
		query,
		sourceQuery,
		primaryRefs,
		standIns = [],
		verb,
		anchor,
		mappings,
		operation,
	} = params
	if (!mappings || mappings.size === 0) return
	// the rows: the levels the primaries sit on, as the placement reads them, when they are several (one lands where the
	// copy is pasted)
	const sourceLevels = await readCopyLevels({ sourceQuery, primaryRefs, standIns })
	if (sourceLevels.length <= 1) return
	const levels = new Map(sourceLevels.map((level) => [level.sourceRef.id, level] as const))
	const chosen: {
		sourceId: string
		tagName: string
		primaryTags: ReadonlySet<string>
		existing: Scl.Ref<Scl.ElementsOf>
	}[] = []
	for (const [sourceId, decision] of mappings) {
		const level = levels.get(sourceId)
		if (!level) continue
		const { tagName } = level.sourceRef
		if (!('existing' in decision)) {
			// `copyCreatesNone` is the one gate of this refusal: a created level is refused where it says the copy creates none
			if (!copyCreatesNone({ scenario: 'copy', verb, mapping: { kind: 'level', tagName } }))
				continue
			return throwRefusal({
				code: 'OPTION_NOT_AVAILABLE',
				reason: 'copy-not-offered',
				meta: { option: 'decisionMappings', value: 'create' },
				detail: `${operation}: a copy places what the <${tagName}> "${sourceId}" holds under a level the document has, it creates none`,
			})
		}
		chosen.push({ sourceId, tagName, primaryTags: level.primaryTags, existing: decision.existing })
	}
	// the elements chosen and their ancestors, read once for every choice
	const records = await query.getRecords(chosen.map(({ existing }) => existing))
	const held = records.flatMap((record) => (record ? [record] : []))
	const chosenAncestries = await query.findAncestorsOfEach(held)
	const ancestorIdsOf = new Map(
		held.map((record, index) => [record.id, (chosenAncestries[index] ?? []).map(({ id }) => id)]),
	)
	chosen.forEach(function assertChoiceFits({ sourceId, tagName, primaryTags, existing }, index) {
		const record = records[index]
		const underAnchor =
			record !== undefined &&
			(record.id === anchor.id || (ancestorIdsOf.get(record.id) ?? []).includes(anchor.id ?? ''))
		invariant(underAnchor, {
			key: SCL_ERRORS.MAPPING_CHOICE_NOT_A_CANDIDATE,
			detail: `${operation}: the content of the <${tagName}> "${sourceId}" lands at or below the ${anchor.tagName} it is pasted under, <${existing.tagName}> "${existing.id}" is not there`,
			meta: { sourceId, tagName, chosen: { tagName: existing.tagName, id: existing.id } },
		})
		for (const primaryTag of primaryTags) {
			assertParentAdmits({ anchor: existing, tagName: primaryTag as Scl.ElementsOf, operation })
		}
	})
}

/**
 * A copied function joins the roles allocating the original, it creates none: a choice creating one in place of such a
 * role is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'mappings', value: 'create', sourceId }`). The roles are the
 * containers `COPY_CREATES_NONE` names, the rows the report marks `canCreate: false`. One read of the roles, only when a choice
 * creates something.
 */
async function assertNoRoleCreated(params: {
	sourceQuery: Core.Query<Config>
	functionRef: SourceFunctionRef
	decisionMappings: DecisionMappings | undefined
	operation: string
}): Promise<void> {
	const { sourceQuery, functionRef, decisionMappings, operation } = params
	const created = [...(decisionMappings ?? [])].filter(([, decision]) => 'create' in decision)
	if (created.length === 0) return
	const roleRefs = await resolveFunctionSatellites(sourceQuery, {
		primaryRef: functionRef,
		containers: COPY_CREATES_NONE.fsd.tagNames,
	})
	const roleIds = new Set(roleRefs.map((roleRef) => roleRef.id))
	const createdRole = created.find(([sourceId]) => roleIds.has(sourceId))
	if (!createdRole) return
	const [sourceId] = createdRole
	return throwRefusal({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'copy-not-offered',
		meta: { option: 'mappings', value: 'create', sourceId },
		detail: `${operation}: a copied function joins the roles allocating the original, it creates none ("${sourceId}")`,
	})
}

/**
 * A Bay copy creates no role for the functions it copies standalone: a choice creating one in place of the role they join is
 * refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'mappings', value: 'create', sourceId }`), as for an `fsd` copy. The
 * roles an Application of the Bay names are the ones a copy to another document creates. One read of the roles chosen, only
 * when a choice creates something.
 */
async function assertNoFunctionRoleCreated(params: {
	sourceQuery: Core.Query<Config>
	scope: BayCopyScope
	decisionMappings: DecisionMappings | undefined
	operation: string
}): Promise<void> {
	const { sourceQuery, scope, decisionMappings, operation } = params
	const created = [...(decisionMappings ?? [])].filter(([, decision]) => 'create' in decision)
	if (created.length === 0) return
	const records = await sourceQuery.any.getRecords(
		created.map(([sourceId]) => ({ tagName: 'AllocationRole' as const, id: sourceId })),
	)
	const refused = records.find(function isFunctionRole(record) {
		return record?.tagName === 'AllocationRole' && !scope.applicationRoleIds.has(record.id)
	})
	if (!refused) return
	return throwRefusal({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'copy-not-offered',
		meta: { option: 'mappings', value: 'create', sourceId: refused.id },
		detail: `${operation}: a copied function joins the roles allocating the original, it creates none ("${refused.id}")`,
	})
}
