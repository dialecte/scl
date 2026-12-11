import type { SpecificationMismatch } from './implementation-conflicts.types'
import type { Scl } from '@/v2019C1/config'
import type { DataTypes } from '@/v2019C1/extensions/data-model/query/data-types.types'

/**
 * A logical node as one side of the check reads it: its class, its type and the data types that type is read in. In a
 * report, the side the update writes carries the group bringing it.
 */
export type ImplementingLogicalNode = {
	lnClass: string
	/** Absent when the logical node names no type. */
	lnType: string | undefined
	types: DataTypes
	/** The group of the report retyping or reclassing the logical node: absent on the project's side. */
	groupId?: string
}

/** The logical node a data record resolves to, and the data path it names there, an array element with its index. */
export type MappedDataOfRecord = {
	logicalNode: Scl.Ref<'LN' | 'LN0'>
	dataPath: readonly string[]
	/** The record's own mapping names it: checked even below a record failing. Absent when it follows the one above. */
	own?: true
}

/** A `DOS`, `SDS` or `DAS` of an LNode, the data records above it, and what implements it, resolved once. */
export type CheckedData = {
	data: Scl.Ref<'DOS' | 'SDS' | 'DAS'>
	/** The ids of the `DOS` and `SDS` above it. */
	above: readonly string[]
	/** Absent when nothing implements it (only a default, or nothing): such a record is not checked. */
	mappedData?: MappedDataOfRecord
}

/**
 * The type an LNode specifies: its own `lnType`, else the type of the specification IED's logical node its specified
 * naming names (`specifiedOn`). Always the project's.
 */
export type SpecifiedType = {
	lnType: string
	specifiedOn?: Scl.Ref<'LN' | 'LN0'>
}

/** The logical node an LNode is bound to as a whole, and its IED. */
export type BoundLogicalNode = {
	logicalNode: Scl.Ref<'LN' | 'LN0'>
	ied: Scl.Ref<'IED'>
	iedName: string
}

/** An LNode the check reads, and what it specifies. */
export type SpecificationPair = {
	lnode: Scl.Ref<'LNode'>
	/** The logical node of a real IED implementing it; absent for an LNode on no IED, checked for its data only. */
	bound?: BoundLogicalNode
	/** `LNodeSpecNaming@sLnClass`; absent without one. */
	specifiedClass?: string
	specifiedType?: SpecifiedType
	/** The data records checked, in document order. */
	data: readonly CheckedData[]
}

export type FindSpecificationMismatchesParams = {
	pair: SpecificationPair
	/** Each logical node the pair reaches, by id, as the side checked reads it. */
	logicalNodes: ReadonlyMap<string, ImplementingLogicalNode>
	/** The data types the specified type is read in: the project's. */
	specifiedTypes: DataTypes
}

/** What `specificationConflictOf` takes. */
export type SpecificationConflictOfParams = {
	pair: SpecificationPair
	mismatches: readonly SpecificationMismatch[]
	/** The groups bringing it: absent on the project as it stands. */
	groupIds?: readonly string[]
}

/** What `logicalNodeReadBy` takes. */
export type LogicalNodeReadByParams = {
	pair: SpecificationPair
	mismatch: SpecificationMismatch
}
