/** What an IED contributes into a subnetwork the project holds: its connections; the rest is the subnetwork's own. */
export const CONTRIBUTED_SUBNETWORK_CHILDREN: ReadonlySet<string> = new Set(['ConnectedAP'])

/** The container an IED's connections land in. */
export const SUBNETWORK_TAG = 'SubNetwork'

/**
 * What the IED contributes below a subnetwork the project holds by its name or by lineage (a first placement, an update
 * of a template's instance): its connections only, the subnetwork's own settings (its bit rate, its text, its private
 * data) being the project's, shared by every IED on it. A subnetwork a fork update matches by uuid is the file's own and
 * follows it; a subnetwork the project lacks is added whole.
 */
export const CONTRIBUTED_CHILDREN: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	[SUBNETWORK_TAG, CONTRIBUTED_SUBNETWORK_CHILDREN],
])

/**
 * The values of a connection the project holds that an IED's newer version of its own file may change, each decided on
 * its own: below an `Address` (the connection's, a `GSE`'s, an `SMV`'s), the text of each `P`, paired by its `type`. A
 * physical connection is not compared.
 */
export const CONNECTION_VALUE_TAGS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	['Address', new Set(['P'])],
])

/** The control block an address of a connection is for, by the tag of the element holding that address. */
export const ADDRESSED_CONTROL_BLOCK_TAGS: ReadonlyMap<string, string> = new Map([
	['GSE', 'GSEControl'],
	['SMV', 'SampledValueControl'],
])
