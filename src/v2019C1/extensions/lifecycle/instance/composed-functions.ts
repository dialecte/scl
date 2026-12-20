import { readAttribute } from '@/v2019C1/helpers'

import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The `uuid`s of every Function an Application composes — collected from the
 * `functionUuid` of each `FunctionRef` in the Application subtree, in one read of its subtree. Shared by the
 * `update.fromAsd` apply cascade and the `reportAsd` report cascade so both walk
 * the composed-function set identically.
 */
export async function collectComposedFunctionUuids(
	sourceQuery: Core.Query<Config>,
	applicationRef: Scl.Ref<'Application'>,
): Promise<Set<string>> {
	const below = await sourceQuery.findDescendants(applicationRef, { collect: 'FunctionRef' })
	const out = new Set<string>()
	for (const record of below.FunctionRef ?? []) {
		const functionUuid = readAttribute({ record, name: 'functionUuid', defaults: 'none' })
		if (functionUuid) out.add(functionUuid)
	}
	return out
}

/**
 * The source Functions an Application composes, each found by the `functionUuid` it refers to, in the order the
 * `FunctionRef`s name them: one read of the Application's subtree and one of the Functions, whatever their number. A
 * uuid naming no Function (a SubFunction, or none) gives none; two Functions sharing a uuid give the first; the same
 * uuid named twice gives one; a `FunctionRef` with no `functionUuid` (named by its path only) is not followed, and an
 * Application composing nothing gives none without a search of the Functions.
 *
 * @intent which functions an application of a template file composes, find the functions a project application refers to
 */
export async function findComposedFunctionRefs(
	sourceQuery: Core.Query<Config>,
	applicationRef: Scl.Ref<'Application'>,
): Promise<Scl.Ref<'Function'>[]> {
	const functionUuids = await collectComposedFunctionUuids(sourceQuery, applicationRef)
	if (functionUuids.size === 0) return []
	const functions = await sourceQuery.any.getRecordsByTagName('Function')
	const idByUuid = new Map<string, string>()
	for (const record of functions) {
		const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
		if (uuid && functionUuids.has(uuid) && !idByUuid.has(uuid)) idByUuid.set(uuid, record.id)
	}
	return [...functionUuids].flatMap(function toRef(functionUuid) {
		const id = idByUuid.get(functionUuid)
		return id ? [{ tagName: 'Function' as const, id }] : []
	})
}

/**
 * The source Functions each of several Applications composes, as {@link findComposedFunctionRefs} finds them for one: the
 * subtrees of all the Applications and the Functions of the document read once, whatever the number of Applications. The
 * lists come in the order of `applicationRefs`.
 *
 * @intent which functions each application of a Bay composes, find the functions several project applications refer to
 */
export async function findComposedFunctionRefsOfEach(
	sourceQuery: Core.Query<Config>,
	applicationRefs: readonly Scl.Ref<'Application'>[],
): Promise<Scl.Ref<'Function'>[][]> {
	if (applicationRefs.length === 0) return []
	const below = await sourceQuery.findDescendantsOfEach([...applicationRefs], {
		collect: 'FunctionRef',
	})
	const uuidsByApplication = below.map(function uuidsOf(found) {
		const uuids = new Set<string>()
		for (const record of found.FunctionRef ?? []) {
			const functionUuid = readAttribute({ record, name: 'functionUuid', defaults: 'none' })
			if (functionUuid) uuids.add(functionUuid)
		}
		return uuids
	})
	if (uuidsByApplication.every((uuids) => uuids.size === 0)) return applicationRefs.map(() => [])
	const functions = await sourceQuery.any.getRecordsByTagName('Function')
	const idByUuid = new Map<string, string>()
	for (const record of functions) {
		const uuid = readAttribute({ record, name: 'uuid', defaults: 'none' })
		if (uuid && !idByUuid.has(uuid)) idByUuid.set(uuid, record.id)
	}
	return uuidsByApplication.map(function refsOf(uuids) {
		return [...uuids].flatMap(function toRef(functionUuid) {
			const id = idByUuid.get(functionUuid)
			return id ? [{ tagName: 'Function' as const, id }] : []
		})
	})
}
