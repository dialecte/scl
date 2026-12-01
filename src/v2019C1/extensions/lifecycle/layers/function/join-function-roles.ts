import { contributeIntoMapped } from './contribute-into-mapped'
import { resolveFunctionSatellites } from './satellites'
import { FUNCTION_ROLE_CONTAINERS } from './satellites.constants'

import { findMappingPolicy, resolveMapping } from '@/v2019C1/extensions/lifecycle/mapping'

import type { JoinFunctionRolesParams } from './join-function-roles.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ContributeResult } from '@/v2019C1/extensions/lifecycle/engine/contribute.types'
import type * as Core from '@dialecte/core'

/**
 * A copied function joins the allocation roles holding the original or one of its subfunctions: each role is mapped
 * (`resolveMapping`, the answer the report read — the role itself where the copy lands inside the level holding it, else
 * the consumer's choice, pre-selected on it) and gains one reference per reference it holds naming what the copy copies,
 * naming the copy once the caller's remap repoints it. No role is created, none duplicated.
 */
export async function joinFunctionRoles(
	tx: Core.Transaction<Config>,
	params: JoinFunctionRolesParams,
): Promise<ContributeResult> {
	const {
		sourceQuery,
		functionRef,
		scope,
		matchKey,
		decisionMappings,
		copy,
		sameDocument,
		landings,
	} = params
	const cloneMappings: Scl.CloneMapping[] = []
	const redirectMappings: ContributeResult['redirectMappings'] = []
	const policy = findMappingPolicy('AllocationRole')
	if (!policy) return { cloneMappings, redirectMappings }

	const roleRefs = await resolveFunctionSatellites(sourceQuery, {
		primaryRef: functionRef,
		containers: FUNCTION_ROLE_CONTAINERS,
	})
	for (const roleRef of roleRefs) {
		if (!roleRef.id) continue
		const source = { ...roleRef, id: roleRef.id }
		const resolved = await resolveMapping(tx, {
			sourceQuery,
			sourceRef: source,
			policy,
			decision: decisionMappings?.get(source.id),
			matchKey,
			landings,
			copy,
		})
		const contributed = await contributeIntoMapped(tx, {
			sourceQuery,
			source,
			resolved,
			scope,
			matchKey,
			sourceIsProject: true,
			sameDocument,
		})
		if (!contributed) continue
		cloneMappings.push(...contributed.cloneMappings)
		redirectMappings.push(...contributed.redirectMappings)
	}
	return { cloneMappings, redirectMappings }
}
