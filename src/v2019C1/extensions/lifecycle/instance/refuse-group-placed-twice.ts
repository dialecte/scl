import { throwRefusal } from '../refusal'
import { isInScope } from './resolve-template-scope'

import { readAttribute } from '@/v2019C1/helpers'

import type { InstanceReader } from './instance.types'
import type {
	InstancesOfLevel,
	RecordsRead,
	RefuseGroupPlacedTwiceParams,
} from './refuse-group-placed-twice.types'
import type { Scl } from '@/v2019C1/config'
import type { SsdScopeUnit } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-ssd-scope.types'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * A template update of a template of several units: a unit with several instances under one level the start reaches is
 * refused `several-instances`, naming the placements in the way, units in the template's order, instances and levels in
 * the document's order. An instance is a level of the unit's tag carrying the unit's lineage itself: a level read as
 * mapped through the elements it holds is never counted. One list of records per unit tag, and one read per level
 * holding several instances.
 */
export async function refuseGroupPlacedTwice(
	reader: InstanceReader,
	params: RefuseGroupPlacedTwiceParams,
): Promise<void> {
	const { sourceQuery, ssdScope, scope, scopeCache, matchKey, operation, targetInstance } = params
	if (!ssdScope.scaffolding || ssdScope.units.length < 2) return

	const unitsByLineage = await unitsOfLineages(sourceQuery, { units: ssdScope.units })
	const holding = await levelsHoldingInstances(reader, { unitsByLineage, matchKey })
	const reached: InstancesOfLevel[] = []
	for (const candidate of holding) {
		const lineages = [...unitsByLineage.keys()].filter(
			(lineage) => (candidate.byLineage.get(lineage)?.length ?? 0) > 1,
		)
		if (lineages.length === 0) continue
		// the start reaches the level holding them: the frame would be reconciled whole
		// dialecte-allow query-in-loop: one read per level holding several instances, remembered
		const inScope =
			scope.kind === 'whole' ||
			(await isInScope(reader, { scope, record: candidate.level, cache: scopeCache }))
		if (inScope) reached.push(candidate)
	}
	const [first] = await inDocumentOrder(reader, { levels: reached })
	if (!first) return

	const duplicated = [...unitsByLineage.keys()].filter(
		(lineage) => (first.byLineage.get(lineage)?.length ?? 0) > 1,
	)
	const instances = duplicated.flatMap((lineage) =>
		(first.byLineage.get(lineage) ?? []).map(({ tagName, id }) => ({ tagName, id })),
	)
	const unit = unitsByLineage.get(duplicated[0])
	if (!unit) return
	return throwRefusal({
		code: 'TARGET_INSTANCE_REQUIRED',
		reason: 'several-instances',
		meta: { verb: 'ssd', named: targetInstance, reason: 'several-instances', instances },
		detail: `${operation}: the ${unit.tagName} "${unit.name}" of the template has ${first.byLineage.get(duplicated[0])?.length} instances under one level; an update from that level or above would move content between the copies, so it is refused: keep one placement of the template, or one per voltage level`,
	})
}

/** Every level of the project holding an instance of a unit, with the instances by the unit's lineage, in document order. */
async function levelsHoldingInstances(
	reader: InstanceReader,
	params: {
		unitsByLineage: Map<string, SsdScopeUnit>
		matchKey: RefuseGroupPlacedTwiceParams['matchKey']
	},
): Promise<InstancesOfLevel[]> {
	const { unitsByLineage, matchKey } = params
	const tags = new Set([...unitsByLineage.values()].map(({ tagName }) => tagName))
	const byParent = new Map<string, Map<string, AnyTrackedRecord[]>>()
	const parents = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const tagName of tags) {
		// dialecte-allow query-in-loop: one list per unit tag, a template holds levels of one or two tags
		const records = await reader.any.getRecordsByTagName(tagName as Scl.ElementsOf)
		for (const record of records) {
			const lineage = readAttribute({ record, name: matchKey, defaults: 'none' })
			if (!lineage || !unitsByLineage.has(lineage) || !record.parent) continue
			const level = byParent.get(record.parent.id) ?? new Map<string, AnyTrackedRecord[]>()
			level.set(lineage, [...(level.get(lineage) ?? []), record])
			byParent.set(record.parent.id, level)
			parents.set(record.parent.id, record.parent as Scl.Ref<Scl.ElementsOf>)
		}
	}
	const levels: InstancesOfLevel[] = []
	for (const [parentId, byLineage] of byParent) {
		const duplicated = [...byLineage.values()].some((records) => records.length > 1)
		if (!duplicated) continue
		// dialecte-allow query-in-loop: one read per level holding several instances
		const level = await reader.any.getRecord(parents.get(parentId) as Scl.Ref<Scl.ElementsOf>)
		if (!level) continue
		levels.push({ level, byLineage: inChildrenOrder({ level, byLineage }) })
	}
	return levels
}

/** The instances of each unit under a level, in the order the level lists its children (the document's order). */
function inChildrenOrder(params: {
	level: AnyTrackedRecord
	byLineage: Map<string, AnyTrackedRecord[]>
}): Map<string, AnyTrackedRecord[]> {
	const { level, byLineage } = params
	const position = new Map(level.children.map(({ id }, index) => [id, index]))
	return new Map(
		[...byLineage].map(([lineage, records]) => [
			lineage,
			[...records].sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0)),
		]),
	)
}

/** The levels in document order: each by the position of its ancestors in their parents, each ancestor read once. */
async function inDocumentOrder(
	reader: InstanceReader,
	params: { levels: InstancesOfLevel[] },
): Promise<InstancesOfLevel[]> {
	const { levels } = params
	if (levels.length < 2) return levels
	const read: RecordsRead = new Map()

	/** The positions of a record and its ancestors in their parents, from the root down. */
	async function pathOf(record: AnyTrackedRecord): Promise<number[]> {
		const path: number[] = []
		let current = record
		while (current.parent) {
			const parentRef = current.parent
			if (!read.has(parentRef.id)) {
				// dialecte-allow query-in-loop: an ancestor is read once and remembered
				const ancestor = await reader.any.getRecord(parentRef as Scl.Ref<Scl.ElementsOf>)
				read.set(parentRef.id, ancestor)
			}
			const parent = read.get(parentRef.id)
			if (!parent) break
			path.unshift(parent.children.findIndex(({ id }) => id === current.id))
			current = parent
		}
		return path
	}

	const keyed: { entry: InstancesOfLevel; path: number[] }[] = []
	for (const entry of levels) {
		// dialecte-allow query-in-loop: a handful of levels hold several instances, each climbed through its ancestors
		const path = await pathOf(entry.level)
		keyed.push({ entry, path })
	}
	return keyed.sort((a, b) => comparePaths(a.path, b.path)).map(({ entry }) => entry)
}

function comparePaths(a: number[], b: number[]): number {
	for (let index = 0; index < Math.min(a.length, b.length); index++) {
		if (a[index] !== b[index]) return a[index] - b[index]
	}
	return a.length - b.length
}

/** The units of a scope by their uuid, in the template's order: what an instance of one carries as its lineage. */
async function unitsOfLineages(
	sourceQuery: RefuseGroupPlacedTwiceParams['sourceQuery'],
	params: { units: SsdScopeUnit[] },
): Promise<Map<string, SsdScopeUnit>> {
	const { units } = params
	const records = await sourceQuery.getRecords(
		units.map(({ tagName, id }) => ({ tagName, id }) as Scl.Ref<Scl.ElementsOf>),
	)
	const byLineage = new Map<string, SsdScopeUnit>()
	for (const [position, unit] of units.entries()) {
		const record = records[position]
		const uuid = record ? readAttribute({ record, name: 'uuid', defaults: 'none' }) : undefined
		if (uuid) byLineage.set(uuid, unit)
	}
	return byLineage
}
