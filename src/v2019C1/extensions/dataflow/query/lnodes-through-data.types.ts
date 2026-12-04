import type { Scl } from '@/v2019C1/config'

/** The data of a logical node an LNode implements through one of its `DOS`, `SDS` or `DAS`. */
export type ImplementedData = {
	lnode: Scl.Ref<'LNode'>
	/** The data path inside the logical node: the data object, then the data attribute. */
	dataPath: readonly string[]
	/** The data path of the LNode the record stands for: what a deeper record of the same LNode may take over. */
	lnodeDataPath: readonly string[]
}

/** The LNodes of the process section turned around through the data mapping, once per call. */
export type LNodesThroughData = {
	/** By logical node id: the LNodes whose data that logical node implements, with the data. */
	implementedBy: ReadonlyMap<string, readonly ImplementedData[]>
	/** By logical node id: the LNodes mapped to it as a whole whose data below are implemented elsewhere. */
	redirectedFrom: ReadonlyMap<string, readonly ImplementedData[]>
	/** By logical node id: the LNodes assigned to no IED some data of which that logical node implements. */
	unassignedByLogicalNode: ReadonlyMap<string, readonly Scl.Ref<'LNode'>[]>
	/** By LNode id: the data mappings the LNode holds that map themselves, the deepest taking over the data below it. */
	mappingsOfLNode: ReadonlyMap<string, readonly ImplementedData[]>
	/** The position of each LNode in the process section: the order each side is given in. */
	positionOf: ReadonlyMap<string, number>
}

/** One data record of an LNode that maps itself to a logical node, with what the LNode would implement there by default. */
export type Implementation = {
	lnode: Scl.Ref<'LNode'>
	/** The LNode is assigned to no IED. */
	assigned: boolean
	/** The id of the logical node implementing the data. */
	implementing: string
	dataPath: readonly string[]
	/** The data path of the LNode the record stands for. */
	lnodeDataPath: readonly string[]
	/** The id of the logical node the LNode is mapped to as a whole, whose data the record may take elsewhere. */
	defaultLn: string | undefined
}
