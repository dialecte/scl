import type { ImplementingLogicalNode, SpecificationPair } from './specification-satisfaction.types'
import type { DataTypes } from '@/v2019C1/extensions/data-model/query/data-types.types'
import type { DataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context.types'
import type { MappedDataNode } from '@/v2019C1/extensions/dataflow/query/resolve-data-allocation.types'
import type { MappedLNode } from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes.types'

export type ReadSpecificationPairsParams = {
	/** The side the LNodes, the logical nodes and the types are read on: its own query, each fact read once. */
	context: Pick<DataflowContext, 'query' | 'processSection' | 'logicalNodeIndex' | 'dataTypes'>
	/**
	 * Which LNodes are kept, from the logical nodes each reaches (the bound one, those its checked data resolve to):
	 * absent, every LNode checked.
	 */
	keep?: (reached: readonly MappedLNode[]) => boolean
}

/** The LNodes kept and what the check reads of them on the side read. */
export type SpecificationPairs = {
	/** In document order of the LNode. */
	pairs: readonly SpecificationPair[]
	/** Each logical node the pairs reach (bound, mapped data, specification), by id, as the side read holds it. */
	logicalNodes: ReadonlyMap<string, ImplementingLogicalNode>
	/** The data types of the side read: absent when no LNode is kept, then nothing past the IED kinds is read. */
	types: DataTypes | undefined
}

/** An LNode kept before its specified type is known: the type candidates its own `lnType` and specification give. */
export type SpecificationPairDraft = Omit<SpecificationPair, 'specifiedType'> & {
	reached: readonly MappedLNode[]
	ownLnType: string | undefined
	specificationLogicalNode: MappedLNode | undefined
}

/** A data record of an LNode checked, with the logical node its mapping resolves to and the data path it names there. */
export type CheckedRecord = {
	node: MappedDataNode
	implementer: MappedLNode
	dataPath: readonly string[]
	/** The record's own mapping names it, not the one of the record above it. */
	own: boolean
}
