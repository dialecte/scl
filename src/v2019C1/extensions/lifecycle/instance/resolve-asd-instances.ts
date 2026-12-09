import { collectComposedFunctionUuids } from './composed-functions'
import { findByOwnUuid, findInstancesByTemplateUuid } from './find-instance'
import { isInScope } from './resolve-template-scope'

import { readAttribute } from '@/v2019C1/helpers'

import type { InstanceReader } from './instance.types'
import type {
	AsdInstances,
	FindComposedFunctionsInScopeParams,
	ReadsApplicationOutsideParams,
	ResolveAsdInstancesParams,
} from './resolve-asd-instances.types'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * The instances of an application an update and its report reach, read once for both:
 *  - no target (scope `whole`): every instance;
 *  - an application target (`instance`, R4): that instance, with every function it composes; the other instances of the
 *    template are read only, claimers of their own functions, never reconciled;
 *  - a container target (`within`, R5): the instances in the scope, written; the instances outside it are read only,
 *    and count as evidence when a function they compose lies in the scope.
 * Without a match, an element of the project carrying the application's own uuid is the instance of a scenario that
 * keeps uuids. A scoped target with none of these is a `miss`.
 */
export async function resolveAsdInstances(
	reader: InstanceReader,
	params: ResolveAsdInstancesParams,
): Promise<AsdInstances> {
	const { scope, policy, sourceUuid, matchKey } = params
	// a new instance is placed whatever the project holds: no existing one is matched
	if (!policy.matchesInstances) return { kind: 'first-placement' }

	const matched = await findInstancesByTemplateUuid(reader, {
		tagName: 'Application',
		sourceUuid,
		matchKey,
	})
	const { applications, readOnly } = await splitByScope(reader, { ...params, matched })
	if (applications.length > 0 || (await composesInScope(reader, { ...params, readOnly })))
		return { kind: 'matched', applications, readOnly }

	// placed keeping the file's uuids: an application of the project already carrying its uuid is its instance, wherever
	// it sits: a uuid names one element of a file, a second is never placed beside it
	if (policy.placementIdentity === 'keep') {
		const owned = await findByOwnUuid(reader, { tagNames: ['Application'], uuid: sourceUuid })
		if (owned.length > 0) return { kind: 'kept', elements: owned }
	}
	if (scope.kind === 'whole') return { kind: 'first-placement' }
	return { kind: 'miss', reason: scope.kind === 'instance' ? 'not-an-instance' : 'no-instance' }
}

/**
 * The records of composed functions the scope reaches: all of them for a scope that is whole or one application (it
 * composes all), else those lying in the scope.
 */
export async function findComposedFunctionsInScope(
	reader: InstanceReader,
	params: FindComposedFunctionsInScopeParams,
): Promise<AnyTrackedRecord[]> {
	const { scope, scopeCache, records } = params
	if (scope.kind !== 'within') return [...records]
	const reached: AnyTrackedRecord[] = []
	for (const record of records) {
		if (await isInScope(reader, { scope, record, cache: scopeCache })) reached.push(record)
	}
	return reached
}

/** The matched instances the scope writes, and those it only reads. */
async function splitByScope(
	reader: InstanceReader,
	params: ResolveAsdInstancesParams & { matched: readonly AnyTrackedRecord[] },
): Promise<{ applications: AnyTrackedRecord[]; readOnly: AnyTrackedRecord[] }> {
	const { scope, scopeCache, matched } = params
	if (scope.kind === 'whole') return { applications: [...matched], readOnly: [] }
	// the other instances of the template are read for what they own and take, so no function of theirs reads as unclaimed
	if (scope.kind === 'instance') {
		return {
			applications: matched.filter((record) => record.id === scope.root.id),
			readOnly: matched.filter((record) => record.id !== scope.root.id),
		}
	}
	const applications: AnyTrackedRecord[] = []
	const readOnly: AnyTrackedRecord[] = []
	for (const record of matched) {
		const inScope = await isInScope(reader, { scope, record, cache: scopeCache })
		;(inScope ? applications : readOnly).push(record)
	}
	return { applications, readOnly }
}

/** Whether an instance outside the scope composes a function inside it: its evidence that the target is not a miss. */
async function composesInScope(
	reader: InstanceReader,
	params: ResolveAsdInstancesParams & { readOnly: readonly AnyTrackedRecord[] },
): Promise<boolean> {
	const { sourceQuery, applicationRef, scope, scopeCache, matchKey, readOnly } = params
	if (scope.kind !== 'within' || readOnly.length === 0) return false
	const composed = await collectComposedFunctionUuids(sourceQuery, applicationRef)
	// the Functions are read once, then those of a composed lineage are kept
	const held = (await reader.any.getRecordsByTagName('Function')).filter((record) => {
		const uuid = readAttribute({ record, name: matchKey, defaults: 'none' })
		return uuid !== undefined && composed.has(uuid)
	})
	const reached = await findComposedFunctionsInScope(reader, { scope, scopeCache, records: held })
	return reached.length > 0
}

/**
 * Whether the project holds the application only outside the scope, an instance of it composing a function inside:
 * its functions in the scope are reconciled, the application is read and never written, nor placed (Q1).
 */
export async function readsApplicationOutside(
	reader: InstanceReader,
	params: ReadsApplicationOutsideParams,
): Promise<boolean> {
	const { sourceQuery, applicationRef, policy } = params
	const { uuid: sourceUuid } = await sourceQuery.getAttributes(applicationRef)
	const found = await resolveAsdInstances(reader, {
		...params,
		sourceUuid,
		matchKey: policy.matchKey,
	})
	return found.kind === 'matched' && found.applications.length === 0
}
