import type { Scl } from '@/v2019C1/config'

/** The communication elements a deleted record's stamps are read on: the IEDs of a subnetwork, or of one access point. */
export const STAMP_ANCHOR_TAGS: ReadonlySet<string> = new Set([
	'SubNetwork',
	'ConnectedAP',
] satisfies Scl.ElementsOf[])

/** What below a ConnectedAP stamps nothing: the physical connection. */
export const STAMPLESS_UNDER_CONNECTED_AP_TAG = 'PhysConn' satisfies Scl.ElementsOf

/** The attribute naming a ConnectedAP's access point by uuid: the access points are read only when one carries it. */
export const STAMP_AP_UUID_ATTRIBUTE = 'apUuid' satisfies Scl.AttributesOf<'ConnectedAP'>
