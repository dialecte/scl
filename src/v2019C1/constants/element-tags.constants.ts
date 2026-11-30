import type { Scl } from '@/v2019C1/config'

/**
 * SCL element tags several modules name. Each tag (or tag list) is declared here once and imported, never restated in a
 * feature folder. A module that gives a tag a role of its own (the root an IED file is placed from, the element a
 * behaviour names its data on) names that role with a constant bound to the one here.
 */

/** The logical nodes of an IED: an LN, then an LN0 (the order a lookup by uuid tries them in). */
export const LOGICAL_NODE_TAGS = ['LN', 'LN0'] as const satisfies readonly Scl.ElementsOf[]

/** The logical node tags, as a set. */
export const LOGICAL_NODE_TAG_SET: ReadonlySet<string> = new Set(LOGICAL_NODE_TAGS)

/** The roots of the process section: substations, lines and processes. */
export const PROCESS_ROOT_TAGS = [
	'Substation',
	'Line',
	'Process',
] as const satisfies readonly Scl.ElementsOf[]

/** The process root tags, as a set. */
export const PROCESS_ROOT_TAG_SET: ReadonlySet<string> = new Set(PROCESS_ROOT_TAGS)

/** The data of an LNode that may be mapped to the logical node implementing it, in the order they are read. */
export const MAPPED_DATA_TAGS = ['DOS', 'SDS', 'DAS'] as const satisfies readonly Scl.ElementsOf[]

/** The mapped data a `DAS` or a nested `SDS` sits below: the nearest of them above is its parent data. */
export const MAPPED_DATA_PARENT_TAG_SET: ReadonlySet<string> = new Set([
	'DOS',
	'SDS',
] satisfies Scl.ElementsOf[])

/** An IED. */
export const IED_TAG = 'IED' satisfies Scl.ElementsOf

/** An access point of an IED. */
export const ACCESS_POINT_TAG = 'AccessPoint' satisfies Scl.ElementsOf

/** A logical device of an IED. */
export const LOGICAL_DEVICE_TAG = 'LDevice' satisfies Scl.ElementsOf

/** A logical node of the process section (a specification), bound to the LN implementing it. */
export const LNODE_TAG = 'LNode' satisfies Scl.ElementsOf
