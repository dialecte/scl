import { resolveSsdEvidence } from '../layers/topology/resolve-ssd-evidence'
import { resolveSsdScope } from '../layers/topology/resolve-ssd-scope'
import { resolveTopologyReconcilables } from '../layers/topology/scope-content'
import { throwRefusal, isRefused } from '../refusal'
import { scenarioPolicy } from '../scenario-policy'
import { refuseGroupPlacedTwice } from './refuse-group-placed-twice'
import { resolveAsdInstances } from './resolve-asd-instances'
import { resolveFsdInstances } from './resolve-fsd-instances'
import { resolveTemplateScope } from './resolve-template-scope'
import { ssdScopeOf } from './ssd-template-scope'
import { NO_INSTANCE } from './template-scope.constants'

import type { InstanceReader } from './instance.types'
import type {
	EntryScope,
	FindInstancesParams,
	FoundInstances,
	ResolveEntryScopeParams,
} from './resolve-entry-scope.types'
import type { ScopeMiss } from './template-scope.types'

/**
 * The scope an entry of a template verb (the report, the apply, the recipe of fsd and asd) runs under, resolved once
 * before anything is staged, and the one place that refuses: a target the verb does not admit, always; a target that
 * holds no instance, when the scenario refuses a scoped miss (`TARGET_INSTANCE_REQUIRED`, `meta: { verb, named, reason }`).
 * Inner calls are given the scope and never refuse: a miss reads there as a first placement.
 */
export async function resolveEntryScope(
	reader: InstanceReader,
	params: ResolveEntryScopeParams,
): Promise<EntryScope> {
	const { sourceQuery, ref, targetInstance, scenario } = params
	const scopeCache = new Map<string, boolean>()
	const policy = scenarioPolicy({ scenario })
	// a template update refuses a unit placed several times under a level its start reaches: the scope is read once
	const ssdScope =
		params.verb === 'ssd' && policy.scopedMiss === 'refuse'
			? await resolveSsdScope(sourceQuery, { ref: params.ref })
			: undefined
	if (!targetInstance) {
		if (ssdScope)
			await refuseGroupPlacedTwice(reader, {
				sourceQuery,
				ssdScope,
				scope: { kind: 'whole' },
				scopeCache,
				matchKey: policy.matchKey,
				operation: params.operation,
				targetInstance,
			})
		return { scope: { kind: 'whole' }, scopeCache }
	}

	const { uuid: sourceUuid } = ref ? await sourceQuery.getAttributes(ref) : { uuid: undefined }
	const answer = await resolveTemplateScope(reader, {
		verb: params.verb,
		ref,
		targetInstance,
		policy,
		sourceUuid,
		operation: params.operation,
	})
	if (isRefused(answer)) return throwRefusal(answer.refused)
	if (answer.kind === 'miss') {
		if (policy.scopedMiss === 'refuse') return refuseMiss({ ...params, reason: answer.reason })
		// a target that holds none, placed as unscoped: nothing is in scope
		return { scope: { kind: 'within', roots: [] }, scopeCache }
	}

	if (ssdScope)
		await refuseGroupPlacedTwice(reader, {
			sourceQuery,
			ssdScope,
			scope: answer,
			scopeCache,
			matchKey: policy.matchKey,
			operation: params.operation,
			targetInstance,
		})
	if (policy.scopedMiss === 'refuse') {
		const found = await findInstances(reader, {
			params,
			scope: answer,
			scopeCache,
			policy,
			sourceUuid,
			ssdScope,
		})
		if (found.miss)
			return refuseMiss({
				...params,
				reason: found.miss.reason,
				instanceAbove: found.evidence?.above?.[0]?.instance,
			})
		return { scope: answer, scopeCache, evidence: found.evidence }
	}
	return { scope: answer, scopeCache }
}

/** What the verb's instances are, under the scope: only a miss is asked of it. */
async function findInstances(
	reader: InstanceReader,
	context: FindInstancesParams,
): Promise<FoundInstances> {
	const { params, scope, scopeCache, policy, sourceUuid } = context
	const { matchKey } = policy
	if (params.verb === 'ssd') {
		const resolved =
			context.ssdScope ?? (await resolveSsdScope(params.sourceQuery, { ref: params.ref }))
		// nothing to reconcile: no instance is missed
		if (!resolved) return { miss: undefined }
		const { applications, standaloneFunctions } = await resolveTopologyReconcilables(
			params.sourceQuery,
			{ scopeRef: resolved.root, leftOut: resolved.leftOut },
		)
		const evidence = await resolveSsdEvidence(reader, {
			sourceQuery: params.sourceQuery,
			scopeRef: resolved.root,
			applicationRefs: applications,
			standaloneFunctions,
			matchKey,
			leftOut: resolved.leftOut,
			scope: ssdScopeOf({ scope }),
			scopeCache,
			scopedMiss: policy.scopedMiss,
		})
		return { miss: evidence.firstPlacement ? NO_INSTANCE : undefined, evidence }
	}
	if (params.verb === 'asd') {
		const found = await resolveAsdInstances(reader, {
			sourceQuery: params.sourceQuery,
			applicationRef: params.ref,
			scope,
			scopeCache,
			sourceUuid,
			policy,
			matchKey,
		})
		return { miss: found.kind === 'miss' ? found : undefined }
	}
	const found = await resolveFsdInstances(reader, {
		scope,
		scopeCache,
		anchor: params.anchor,
		sourceUuid,
		policy,
		matchKey,
	})
	return { miss: found.kind === 'miss' ? found : undefined }
}

/**
 * The refusal of a template update that starts from a target holding no instance. When the start sits below a level an
 * earlier placement made, `meta.instanceAbove` names that level of the project: the instance a start from it would reach.
 */
function refuseMiss(
	params: ResolveEntryScopeParams & {
		reason: ScopeMiss['reason']
		instanceAbove?: { tagName: string; id: string }
	},
): never {
	const { verb, targetInstance, operation, reason, instanceAbove } = params
	return throwRefusal({
		code: 'TARGET_INSTANCE_REQUIRED',
		reason,
		meta: {
			verb,
			named: targetInstance,
			reason,
			...(instanceAbove
				? { instanceAbove: { tagName: instanceAbove.tagName, id: instanceAbove.id } }
				: {}),
		},
		detail: `${operation}: the update starts from a ${targetInstance?.tagName} that holds no instance of the template (${reason}); a template update places none`,
	})
}
