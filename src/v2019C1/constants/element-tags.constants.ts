import { PARENTS } from '@/v2019C1/definition/constants.generated'

import type { Scl } from '@/v2019C1/config'

/**
 * SCL element tags several modules name. Each tag (or tag list) is declared here once and imported, never restated in a
 * feature folder; what the definition already gives (a tag's parents) is read from the generated definition. A copy
 * that only named the tag imports it directly. A role whose name says more than its tag (`IED_ROOT_TAG`,
 * `BEHAVIOR_DATA_HOLDER_TAG`, `SPECIFICATION_BINDING_TAGS`, `TERMINAL_CONTAINER_TAGS`) keeps its own constant, bound to the
 * one here.
 */

/** The logical nodes of an IED: an LN, then an LN0 (the order a lookup by uuid tries them in). */
export const LOGICAL_NODE_TAGS = ['LN', 'LN0'] as const satisfies readonly Scl.ElementsOf[]

/** The logical node tags, as a set. */
export const LOGICAL_NODE_TAG_SET: ReadonlySet<string> = new Set(LOGICAL_NODE_TAGS)

/** An application of the function templates. */
export const APPLICATION_TAG = 'Application' satisfies Scl.ElementsOf

/** A function of the function templates. */
export const FUNCTION_TAG = 'Function' satisfies Scl.ElementsOf

/** A substation of the process section. */
export const SUBSTATION_TAG = 'Substation' satisfies Scl.ElementsOf

/**
 * The tags an update starts from: an application, a function or a substation instance. What a newer template may add
 * under one of them is read from the generated definition.
 */
export const TEMPLATE_INSTANCE_ROOT_TAGS = [APPLICATION_TAG, FUNCTION_TAG, SUBSTATION_TAG] as const

/** A line of the process section. */
export const LINE_TAG = 'Line' satisfies Scl.ElementsOf

/** A process of the process section. */
export const PROCESS_TAG = 'Process' satisfies Scl.ElementsOf

/** The roots of the process section: substations, lines and processes. */
export const PROCESS_ROOT_TAGS = [SUBSTATION_TAG, LINE_TAG, PROCESS_TAG] as const

/** The process root tags, as a set. */
export const PROCESS_ROOT_TAG_SET: ReadonlySet<string> = new Set(PROCESS_ROOT_TAGS)

/** The data of an LNode that may be mapped to the logical node implementing it, in the order they are read. */
export const MAPPED_DATA_TAGS = ['DOS', 'SDS', 'DAS'] as const satisfies readonly Scl.ElementsOf[]

/** The mapped data a `DAS` or a nested `SDS` sits below: the nearest of them above is its parent data. */
export const MAPPED_DATA_PARENT_TAG_SET: ReadonlySet<string> = new Set(PARENTS.DAS)

/** An IED. */
export const IED_TAG = 'IED' satisfies Scl.ElementsOf

/** An access point of an IED. */
export const ACCESS_POINT_TAG = 'AccessPoint' satisfies Scl.ElementsOf

/** A logical device of an IED. */
export const LOGICAL_DEVICE_TAG = 'LDevice' satisfies Scl.ElementsOf

/** A logical node of the process section (a specification), bound to the LN implementing it. */
export const LNODE_TAG = 'LNode' satisfies Scl.ElementsOf
