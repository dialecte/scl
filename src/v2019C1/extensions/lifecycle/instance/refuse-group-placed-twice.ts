import { throwRefusal } from '../refusal'
import { isInScope } from './resolve-template-scope'

import { readAttribute } from '@/v2019C1/helpers'

import type { InstanceReader } from './instance.types'
import type { RefuseGroupPlacedTwiceParams } from './resolve-entry-scope.types'
import type { Scl } from '@/v2019C1/config'
import type { SsdScopeUnit } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-ssd-scope.types'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * A template update of a template of several units: a unit with several instances under one level the start reaches is
 * refused `several-instances`, naming the placements in the way. An instance is a level of the unit's tag carrying the
 * unit's lineage itself: a level read as mapped through the elements it holds is never counted. One list of records per
 * unit tag, and one read per level holding several instances.
 */
export async function refuseGroupPlacedTwice(
	reader: InstanceReader,
	params: RefuseGroupPlacedTwiceParams,
): Promise<void> {
	const { sourceQuery, ssdScope, scope, scopeCache, matchKey, operation, targetInstance } = params
	if (!ssdScope.scaffolding || ssdScope.units.length < 2) return

	const unitsByLineage = await unitsOfLineages(sourceQuery, { units: ssdScope.units })
	const tags = new Set([...unitsByLineage.values()].map(({ tagName }) => tagName))
	// per level, in the order the project lists them: each unit of the template with its instances there
	const instancesByLevel = new Map<string, Map<string, AnyTrackedRecord[]>>()
	for (const tagName of tags) {
		// dialecte-allow query-in-loop: one list per unit tag, a template holds levels of one or two tags
		const records = await reader.any.getRecordsByTagName(tagName as Scl.ElementsOf)
		for (const record of records) {
			const lineage = readAttribute({ record, name: matchKey, defaults: 'none' })
			if (!lineage || !unitsByLineage.has(lineage) || !record.parent) continue
			const level = instancesByLevel.get(record.parent.id) ?? new Map<string, AnyTrackedRecord[]>()
			level.set(lineage, [...(level.get(lineage) ?? []), record])
			instancesByLevel.set(record.parent.id, level)
		}
	}

	for (const byLineage of instancesByLevel.values()) {
		const duplicated = [...unitsByLineage.keys()].filter(
			(lineage) => (byLineage.get(lineage)?.length ?? 0) > 1,
		)
		if (duplicated.length === 0) continue
		// the start reaches the level holding them: the frame would be reconciled whole
		if (scope.kind !== 'whole') {
			const [first] = byLineage.get(duplicated[0]) ?? []
			const parent = first.parent as Scl.Ref<Scl.ElementsOf>
			// dialecte-allow query-in-loop: one read per level holding several instances, remembered
			const parentRecord = await reader.any.getRecord(parent)
			const inScope =
				!!parentRecord &&
				(await isInScope(reader, { scope, record: parentRecord, cache: scopeCache }))
			if (!inScope) continue
		}
		const instances = duplicated.flatMap((lineage) =>
			(byLineage.get(lineage) ?? []).map(({ tagName, id }) => ({ tagName, id })),
		)
		const [firstLineage] = duplicated
		const unit = unitsByLineage.get(firstLineage)
		return throwRefusal({
			code: 'TARGET_INSTANCE_REQUIRED',
			reason: 'several-instances',
			meta: { verb: 'ssd', named: targetInstance, reason: 'several-instances', instances },
			detail: `${operation}: the ${unit?.tagName} "${unit?.name}" of the template has ${byLineage.get(firstLineage)?.length} instances under one level; an update from that level or above would move content between the copies, so it is refused: keep one placement of the template, or one per voltage level`,
		})
	}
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
