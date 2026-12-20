import { findComposedFunctionRefsOfEach } from '@/v2019C1/extensions/lifecycle/instance/composed-functions'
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
	return {
		bayRef,
		applications: applicationRefs,
		heldFunctionRefs: held.map((record) => ({ tagName: 'Function' as const, id: record.id })),
		composedFunctionRefs: [...composedByFunction.values()],
		outsideFunctionRefs: outside,
		writtenWithBayIds: new Set([...categoryRefs, ...roleRefs].map((record) => record.id)),
		applicationRoleIds: new Set(roles.map((record) => record.id)),
	}
}
