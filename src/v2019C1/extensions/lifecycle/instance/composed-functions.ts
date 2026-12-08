import { scopeToTargetInstance } from '@/v2019C1/extensions/lifecycle/instance/find-instance'
import { readAttribute } from '@/v2019C1/helpers'

import type { Scl, Config } from '@/v2019C1/config'
import type {
	InstanceReader,
	TargetInstances,
} from '@/v2019C1/extensions/lifecycle/instance/instance.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The `uuid`s of every Function an Application composes — collected from the
 * `functionUuid` of each `FunctionRef` in the Application subtree. Shared by the
 * `update.fromAsd` apply cascade and the `reportAsd` report cascade so both walk
 * the composed-function set identically.
 */
export async function collectComposedFunctionUuids(
	sourceQuery: Core.Query<Config>,
	applicationRef: Scl.Ref<'Application'>,
): Promise<Set<string>> {
	const out = new Set<string>()
	const applicationTree = await sourceQuery.any.getTree(applicationRef)
	if (applicationTree) await walk(sourceQuery, applicationTree, out)
	return out
}

/**
 * The matched Applications whose semantic topology belongs to the requested
 * target: each has a FunctionRef whose uuid names a Function or SubFunction in
 * that target's scope.
 */
export async function collectApplicationIdsInFunctionScope(
	reader: InstanceReader,
	params: {
		applications: readonly Scl.Ref<'Application'>[]
		targetInstance: TargetInstances | undefined
	},
): Promise<Set<string>> {
	const { applications, targetInstance } = params
	if (targetInstance === undefined) return new Set()

	const [functions, subFunctions] = await Promise.all([
		reader.any.getRecordsByTagName('Function'),
		reader.any.getRecordsByTagName('SubFunction'),
	])
	const scopedFunctions = await scopeToTargetInstance(reader, {
		instances: [...functions, ...subFunctions],
		targetInstance,
	})
	const scopedUuids = new Set(
		scopedFunctions
			.map((record) => readAttribute({ record, name: 'uuid', defaults: 'none' }))
			.filter((uuid): uuid is string => uuid !== undefined),
	)

	const applicationIds = new Set<string>()
	for (const application of applications) {
		const composedUuids = await collectComposedFunctionUuids(reader, application)
		if ([...composedUuids].some((uuid) => scopedUuids.has(uuid))) {
			applicationIds.add(application.id)
		}
	}
	return applicationIds
}

async function walk(
	sourceQuery: Core.Query<Config>,
	node: AnyTreeRecord,
	out: Set<string>,
): Promise<void> {
	if (node.tagName === 'FunctionRef') {
		const functionUuid = await sourceQuery.any.getAttribute(node, { name: 'functionUuid' })
		if (functionUuid) out.add(functionUuid)
	}
	for (const child of node.tree) await walk(sourceQuery, child, out)
}

/** The source Functions an Application composes, each found by the `functionUuid` it refers to. */
export async function findComposedFunctionRefs(
	sourceQuery: Core.Query<Config>,
	applicationRef: Scl.Ref<'Application'>,
): Promise<Scl.Ref<'Function'>[]> {
	const functionUuids = await collectComposedFunctionUuids(sourceQuery, applicationRef)

	const functionRefs: Scl.Ref<'Function'>[] = []
	for (const functionUuid of functionUuids) {
		const [sourceFunction] = await sourceQuery.any.findByAttributes({
			tagName: 'Function',
			attributes: { uuid: functionUuid },
		})
		if (sourceFunction) functionRefs.push({ tagName: 'Function', id: sourceFunction.id })
	}
	return functionRefs
}
