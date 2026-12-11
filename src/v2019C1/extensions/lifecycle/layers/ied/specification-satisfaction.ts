import { ARRAY_INDEX_SUFFIX } from './specification-satisfaction.constants'

import { splitDataPath } from '@/v2019C1/extensions/data-model/query/split-data-path'

import type { SpecificationConflict, SpecificationMismatch } from './implementation-conflicts.types'
import type {
	CheckedData,
	FindSpecificationMismatchesParams,
	ImplementingLogicalNode,
	SpecificationPair,
	SpecifiedType,
} from './specification-satisfaction.types'
import type {
	DataTypeMember,
	DataTypes,
} from '@/v2019C1/extensions/data-model/query/data-types.types'

/**
 * What the logical nodes implementing an LNode leave short of what it specifies, from records held: the class its
 * specified naming keeps against the bound logical node's (`ln-class`); each `DOS` / `SDS` / `DAS` its mapping
 * resolves, its data path split in the type of the logical node it reaches, on that logical node's side
 * (`data-missing`, one per record, at the topmost failing one, a record mapped on its own checked below it, an array
 * index ignored); each data object and sub data object of the specified type, by name, in the bound logical node's type
 * (`type-data-missing`). In that order, each in document or type order. Reads nothing.
 */
export function findSpecificationMismatches(
	params: FindSpecificationMismatchesParams,
): SpecificationMismatch[] {
	const { pair, logicalNodes, specifiedTypes } = params
	const bound = pair.bound && logicalNodes.get(pair.bound.logicalNode.id)
	return [
		...classMismatches({ specifiedClass: pair.specifiedClass, bound }),
		...dataMismatches({ data: pair.data, logicalNodes }),
		...typeMismatches({ specifiedType: pair.specifiedType, bound, specifiedTypes }),
	]
}

/** The conflict of an LNode: its bound logical node and IED when it has one, its mismatches and the groups bringing them. */
export function specificationConflictOf(params: {
	pair: SpecificationPair
	mismatches: readonly SpecificationMismatch[]
	groupIds?: readonly string[]
}): SpecificationConflict {
	const { pair, mismatches, groupIds } = params
	return {
		lnode: pair.lnode,
		...(pair.bound ? { logicalNode: pair.bound.logicalNode, ied: pair.bound.iedName } : {}),
		mismatches,
		...(groupIds ? { groupIds } : {}),
	}
}

/** The logical node a mismatch reads: the one the data resolves to, else the bound one. */
export function logicalNodeReadBy(params: {
	pair: SpecificationPair
	mismatch: SpecificationMismatch
}): string | undefined {
	const { pair, mismatch } = params
	return mismatch.kind === 'data-missing' ? mismatch.logicalNode.id : pair.bound?.logicalNode.id
}

function classMismatches(params: {
	specifiedClass: string | undefined
	bound: ImplementingLogicalNode | undefined
}): SpecificationMismatch[] {
	const { specifiedClass, bound } = params
	if (!specifiedClass || !bound || bound.lnClass === specifiedClass) return []
	return [{ kind: 'ln-class', specified: specifiedClass, implemented: bound.lnClass }]
}

function dataMismatches(params: {
	data: readonly CheckedData[]
	logicalNodes: ReadonlyMap<string, ImplementingLogicalNode>
}): SpecificationMismatch[] {
	const { data, logicalNodes } = params
	const failed = new Set<string>()
	const mismatches: SpecificationMismatch[] = []
	for (const record of data) {
		const { mappedData } = record
		// a record following the mapping of a failing record above it is that record's failure; one mapped on its own is not
		if (!mappedData || (!mappedData.own && record.above.some((id) => failed.has(id)))) continue
		const side = logicalNodes.get(mappedData.logicalNode.id)
		if (!side) continue
		const dataPath = mappedData.dataPath.map((segment) => segment.replace(ARRAY_INDEX_SUFFIX, ''))
		const split =
			side.lnType === undefined
				? undefined
				: splitDataPath({ qualifier: dataPath.join('.'), lnType: side.lnType, types: side.types })
		if (split) continue
		failed.add(record.data.id)
		mismatches.push({
			kind: 'data-missing',
			data: record.data,
			logicalNode: mappedData.logicalNode,
			dataPath,
		})
	}
	return mismatches
}

function typeMismatches(params: {
	specifiedType: SpecifiedType | undefined
	bound: ImplementingLogicalNode | undefined
	specifiedTypes: DataTypes
}): SpecificationMismatch[] {
	const { specifiedType, bound, specifiedTypes } = params
	if (!specifiedType || !bound) return []
	const { lnType, specifiedOn } = specifiedType
	const missing = missingMembers({
		specified: specifiedTypes.lnodeTypesById.get(lnType) ?? [],
		bound: (bound.lnType && bound.types.lnodeTypesById.get(bound.lnType)) || [],
		path: [],
		specifiedTypes,
		boundTypes: bound.types,
	})
	return missing.map((dataPath) => ({
		kind: 'type-data-missing',
		lnType,
		...(specifiedOn ? { specifiedOn } : {}),
		dataPath,
	}))
}

/**
 * The paths of the data objects and sub data objects of `specified` no member of `bound` of the same name holds, each
 * side following its own data object type below a member both hold.
 */
function missingMembers(params: {
	specified: readonly DataTypeMember[]
	bound: readonly DataTypeMember[]
	path: readonly string[]
	specifiedTypes: DataTypes
	boundTypes: DataTypes
}): (readonly string[])[] {
	const { specified, bound, path, specifiedTypes, boundTypes } = params
	return specified.flatMap(function missingBelow(member): (readonly string[])[] {
		const memberPath = [...path, member.name]
		const held = bound.find((candidate) => candidate.name === member.name)
		if (!held) return [memberPath]
		return missingMembers({
			specified: subObjectsOf({ member, types: specifiedTypes }),
			bound: subObjectsOf({ member: held, types: boundTypes }),
			path: memberPath,
			specifiedTypes,
			boundTypes,
		})
	})
}

function subObjectsOf(params: {
	member: DataTypeMember
	types: DataTypes
}): readonly DataTypeMember[] {
	const { member, types } = params
	return (member.type && types.doTypesById.get(member.type)?.subObjects) || []
}
