import { boundIeds } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds'
import { findComposedFunctionRefsOfEach } from '@/v2019C1/extensions/lifecycle/instance/composed-functions'
import { throwRefusal } from '@/v2019C1/extensions/lifecycle/refusal'
import { readAttribute } from '@/v2019C1/helpers'

import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * What the copy of a Bay is made of, read once for the fit check, the report and the apply: one read of the Bay's subtree,
 * one of the Applications' subtrees and of the Functions of the document, and one of the roles the Applications name,
 * whatever the number of Applications and Functions.
 */
export async function readBayCopyScope(params: {
	sourceQuery: Core.Query<Config>
	bayRef: Scl.Ref<'Bay'>
	/** The IEDs the consumer asks to carry (`copiedIeds`): each refused when the Bay does not hold it alone. */
	copiedIedRefs?: readonly Scl.Ref<'IED'>[]
}): Promise<BayCopyScope> {
	const { sourceQuery, bayRef } = params
	const {
		Application: applications = [],
		Function: held = [],
		FunctionCatRef: categoryRefs = [],
		FunctionRef: roleRefs = [],
		AllocationRoleRef: roleNames = [],
	} = await sourceQuery.findDescendants(bayRef, {
		collect: ['Application', 'Function', 'FunctionCatRef', 'FunctionRef', 'AllocationRoleRef'],
	})
	const applicationRefs = applications.map((record) => ({
		tagName: 'Application' as const,
		id: record.id,
	}))
	const composed = await findComposedFunctionRefsOfEach(sourceQuery, applicationRefs)
	const inBay = new Set(held.map((record) => record.id))
	const composedByFunction = new Map<string, Scl.Ref<'Function'>>()
	for (const ref of composed.flat()) composedByFunction.set(ref.id, ref)
	const outside = [...composedByFunction.values()].filter((ref) => !inBay.has(ref.id))
	const roleUuids = roleNames.flatMap(function uuidOf(record) {
		const uuid = readAttribute({ record, name: 'allocationRoleUuid', defaults: 'none' })
		return uuid ? [uuid] : []
	})
	const roles =
		roleUuids.length > 0
			? await sourceQuery.any.findByAttributes({
					tagName: 'AllocationRole',
					attributes: { uuid: roleUuids },
				})
			: []
	const copiedIeds = await readCopiedIeds({
		sourceQuery,
		bayRef,
		copiedIedRefs: params.copiedIedRefs ?? [],
	})
	return {
		bayRef,
		applications: applicationRefs,
		heldFunctionRefs: held.map((record) => ({ tagName: 'Function' as const, id: record.id })),
		composedFunctionRefs: [...composedByFunction.values()],
		outsideFunctionRefs: outside,
		writtenWithBayIds: new Set([...categoryRefs, ...roleRefs].map((record) => record.id)),
		applicationRoleIds: new Set(roles.map((record) => record.id)),
		copiedIeds,
	}
}

/**
 * The IEDs a Bay copy carries, each checked against what the Bay ties to IEDs (`boundIeds`): one the Bay alone uses
 * travels, one it shares with another Bay (`ied-shared`) or does not use (`ied-not-bound`) is refused, naming it.
 */
async function readCopiedIeds(params: {
	sourceQuery: Core.Query<Config>
	bayRef: Scl.Ref<'Bay'>
	copiedIedRefs: readonly Scl.Ref<'IED'>[]
}): Promise<BayCopyScope['copiedIeds']> {
	const { sourceQuery, bayRef, copiedIedRefs } = params
	if (copiedIedRefs.length === 0) return []
	const { ieds } = await boundIeds(sourceQuery, { scopeRef: bayRef })
	const bound = new Map(ieds.map((entry) => [entry.ied.id, entry] as const))
	return copiedIedRefs.map(function checked(ref) {
		const entry = bound.get(ref.id)
		if (!entry || entry.assignment !== 'full') {
			const reason = entry ? 'ied-shared' : 'ied-not-bound'
			return throwRefusal({
				code: 'OPTION_NOT_AVAILABLE',
				reason,
				meta: { option: 'copiedIeds', value: ref.id },
				detail: `lifecycle (ssd, copy): the IED ${ref.id} ${reason === 'ied-shared' ? 'serves another Bay too' : 'serves none of the Bay'}, only an IED the Bay alone uses is copied with it`,
			})
		}
		return { ref: entry.ied, name: entry.name }
	})
}
