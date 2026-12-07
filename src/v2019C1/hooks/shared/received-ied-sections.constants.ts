import { DESCENDANTS } from '@/v2019C1/definition/constants.generated'

import type { Scl } from '@/v2019C1/config'

/** The element holding an LN link of the substation: bound to a logical node by its names or its `lnUuid`. */
export const LN_LINK_TAG = 'LNode' satisfies Scl.ElementsOf

/** The element holding an IED access point's addresses in a subnetwork, named by its `iedName` or `apUuid`. */
export const CONNECTED_AP_TAG = 'ConnectedAP' satisfies Scl.ElementsOf

/** The tags an LN link and what it holds may carry: a write of one may sit in the LN link of a received IED. */
export const LN_LINK_SECTION_TAGS: ReadonlySet<string> = new Set([
	LN_LINK_TAG,
	...DESCENDANTS.LNode,
])

/** The tags a ConnectedAP and what it holds may carry: a write of one may sit in the addresses of a received IED. */
export const ADDRESS_SECTION_TAGS: ReadonlySet<string> = new Set([
	CONNECTED_AP_TAG,
	...DESCENDANTS.ConnectedAP,
])

/** The attribute binding an LN link to its IED by name, and to its logical node by uuid. */
export const LN_LINK_IED_NAME_ATTRIBUTE = 'iedName' satisfies Scl.AttributesOf<'LNode'>
export const LN_LINK_UUID_ATTRIBUTE = 'lnUuid' satisfies Scl.AttributesOf<'LNode'>

/** The attributes naming a ConnectedAP's IED, and its access point by uuid and by name. */
export const CONNECTED_AP_IED_NAME_ATTRIBUTE = 'iedName' satisfies Scl.AttributesOf<'ConnectedAP'>
export const CONNECTED_AP_UUID_ATTRIBUTE = 'apUuid' satisfies Scl.AttributesOf<'ConnectedAP'>
export const CONNECTED_AP_NAME_ATTRIBUTE = 'apName' satisfies Scl.AttributesOf<'ConnectedAP'>

/** The logical node tags an LN link's `lnUuid` names, the LN first. */
export const LN_LINK_TARGET_TAGS = ['LN', 'LN0'] as const satisfies readonly Scl.ElementsOf[]

/** The tag an access point's uuid is carried by. */
export const ACCESS_POINT_TARGET_TAGS = ['AccessPoint'] as const satisfies readonly Scl.ElementsOf[]

/** The element of an access point reaching another access point's server, and the attribute naming that access point. */
export const SERVER_AT_TAG = 'ServerAt' satisfies Scl.ElementsOf
export const SERVER_AT_AP_NAME_ATTRIBUTE = 'apName' satisfies Scl.AttributesOf<'ServerAt'>

/** The tags an LNode's `lnUuid` or a ConnectedAP's `apUuid` may name. */
export const UUID_TARGET_TAGS: readonly Scl.ElementsOf[] = [
	...LN_LINK_TARGET_TAGS,
	...ACCESS_POINT_TARGET_TAGS,
]

/** The control block a ConnectedAP's GSE or SMV gives the address of, by the address's tag. */
export const CONTROL_BLOCK_OF_ADDRESS: ReadonlyMap<string, Scl.ElementsOf> = new Map([
	['GSE', 'GSEControl'],
	['SMV', 'SampledValueControl'],
])

/** The attributes of a GSE or SMV naming its control block: the logical device's inst and the control block's name. */
export const ADDRESS_LD_INST_ATTRIBUTE = 'ldInst' satisfies Scl.AttributesOf<'GSE'>
export const ADDRESS_CB_NAME_ATTRIBUTE = 'cbName' satisfies Scl.AttributesOf<'GSE'>

/** The attribute giving a logical device's instance, and an element's uuid. */
export const LOGICAL_DEVICE_INST_ATTRIBUTE = 'inst' satisfies Scl.AttributesOf<'LDevice'>
export const ELEMENT_UUID_ATTRIBUTE = 'uuid' satisfies Scl.AttributesOf<'AccessPoint'>
