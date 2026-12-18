import {
	FUNCTION_REFERENCE_BY_CONTAINER,
	FUNCTION_SATELLITE_CONTAINERS,
} from './satellites.constants'

import { toRef } from '@dialecte/core/helpers'

import { readAttribute } from '@/v2019C1/helpers'
import { sortInDocumentOrder } from '@/v2019C1/helpers/document-order'

import type { FunctionSatelliteContainer } from './satellites.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { SourceFunctionRef } from '@/v2019C1/extensions/lifecycle/contract.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * Resolve the function-layer satellites carried by a function: the external
 * containers (e.g. `FunctionCategory`) that reference the function — or any of
 * its `SubFunction` descendants — via a reverse edge (`findRefsPointingTo`). This
 * is the shared "find" the report fold and the apply reconcile both dispatch to.
 */
export async function resolveFunctionSatellites(
	query: Core.Query<Config>,
	params: {
		primaryRef: SourceFunctionRef
		/** References left out (record ids): a satellite reached only through them is not resolved. */
		leftOut?: ReadonlySet<string>
		/** The container tags looked for. Default: the function layer's satellites ({@link FUNCTION_SATELLITE_CONTAINERS}). */
		containers?: readonly FunctionSatelliteContainer[]
	},
): Promise<Scl.Ref<Scl.ElementsOf>[]> {
	const { primaryRef, leftOut } = params
	const containers = params.containers ?? FUNCTION_SATELLITE_CONTAINERS

	// the function itself plus its SubFunction descendants may each carry satellites
	const primary = await query.getRecord(primaryRef)
	const { SubFunction: subFunctions = [] } = await query.findDescendants(primaryRef, {
		collect: 'SubFunction',
	})
	const uuids = [primary, ...subFunctions].flatMap(function uuidOf(record) {
		const uuid = record ? readAttribute({ record, name: 'uuid' }) : undefined
		return uuid ? [uuid] : []
	})
	if (uuids.length === 0) return []

	// the references naming them, one read per container tag looked for, then the ancestors of all of them in one read
	// per level: each reference's container is its nearest ancestor of a container tag
	const categoryReferences = await findReferencesHeldBy(query, {
		container: 'FunctionCategory',
		containers,
		uuids,
	})
	const roleReferences = await findReferencesHeldBy(query, {
		container: 'AllocationRole',
		containers,
		uuids,
	})
	const found = [categoryReferences, roleReferences]
	const referrers = found.flat().filter((referrer) => !leftOut?.has(referrer.id))
	const ancestries = referrers.length > 0 ? await query.any.findAncestorsOfEach(referrers) : []

	const containerTags = new Set<string>(containers)
	const held = new Map<string, AnyTrackedRecord>()
	for (const ancestors of ancestries) {
		const container = ancestors.find(function isContainer(ancestor) {
			return containerTags.has(ancestor.tagName)
		})
		if (container && !held.has(container.id)) held.set(container.id, container)
	}
	// a store lists the subfunctions and the references by record id: the satellites follow the document's order
	const ordered = await sortInDocumentOrder(query, { records: [...held.values()] })
	return ordered.map(function refOf(container) {
		return toRef(container) as Scl.Ref<Scl.ElementsOf>
	})
}

/**
 * The categories classifying each function (or one of its subfunctions), for several functions at once, in the order
 * given: the functions, their subfunctions, the references naming them, those references' ancestors and the document
 * order each read once for all of them, whatever their number.
 */
export async function resolveFunctionSatellitesOfEach(
	query: Core.Query<Config>,
	params: { primaryRefs: readonly Scl.Ref<'Function'>[] },
): Promise<Scl.Ref<Scl.ElementsOf>[][]> {
	const { primaryRefs } = params
	if (primaryRefs.length === 0) return []

	const primaries = await query.any.getRecords([...primaryRefs])
	const descendants = await query.findDescendantsOfEach([...primaryRefs], {
		collect: 'SubFunction',
	})
	const uuidsByFunction = primaries.map(function uuidsOf(primary, index) {
		const subFunctions = descendants[index]?.SubFunction ?? []
		return new Set(
			[primary, ...subFunctions].flatMap(function uuidOf(record) {
				const uuid = record ? readAttribute({ record, name: 'uuid' }) : undefined
				return uuid ? [uuid] : []
			}),
		)
	})
	const uuids = [...new Set(uuidsByFunction.flatMap((byFunction) => [...byFunction]))]
	if (uuids.length === 0) return primaryRefs.map(() => [])

	const referrers = await query.any.findByAttributes({
		tagName: FUNCTION_REFERENCE_BY_CONTAINER.FunctionCategory,
		attributes: { functionUuid: uuids },
	})
	const ancestries = referrers.length > 0 ? await query.any.findAncestorsOfEach(referrers) : []

	const held = new Map<string, AnyTrackedRecord>()
	const containerIdsByUuid = new Map<string, Set<string>>()
	referrers.forEach(function holdContainer(referrer, index) {
		const container = (ancestries[index] ?? []).find(function isContainer(ancestor) {
			return ancestor.tagName === 'FunctionCategory'
		})
		const uuid = readAttribute({ record: referrer, name: 'functionUuid' })
		if (!container || !uuid) return
		held.set(container.id, container)
		const ids = containerIdsByUuid.get(uuid) ?? new Set<string>()
		ids.add(container.id)
		containerIdsByUuid.set(uuid, ids)
	})
	const ordered = await sortInDocumentOrder(query, { records: [...held.values()] })
	return uuidsByFunction.map(function satellitesOf(byFunction) {
		const ids = new Set(
			[...byFunction].flatMap((uuid) => [...(containerIdsByUuid.get(uuid) ?? [])]),
		)
		return ordered
			.filter((container) => ids.has(container.id))
			.map((container) => toRef(container) as Scl.Ref<Scl.ElementsOf>)
	})
}

/** The references a container tag holds naming one of `uuids` — none when that tag is not looked for. One read. */
async function findReferencesHeldBy(
	query: Core.Query<Config>,
	params: {
		container: FunctionSatelliteContainer
		containers: readonly FunctionSatelliteContainer[]
		uuids: string[]
	},
): Promise<AnyTrackedRecord[]> {
	const { container, containers, uuids } = params
	if (!containers.includes(container)) return []
	return query.any.findByAttributes({
		tagName: FUNCTION_REFERENCE_BY_CONTAINER[container],
		attributes: { functionUuid: uuids },
	})
}
