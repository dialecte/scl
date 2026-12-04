/** An address a `ConnectedAP` publishes a control block at: a `GSE` or an `SMV` with the control block it names. */
export type PublishedAddress = {
	tagName: 'GSE' | 'SMV'
	ldInst: string | undefined
	cbName: string | undefined
	cbUuid: string | undefined
}

/** A `ConnectedAP` of the Communication section: the IED and access point it connects, to which subnetwork, and what it publishes. */
export type ConnectedApNode = {
	/** The id of the `SubNetwork` holding it. */
	subNetwork: string
	iedName: string
	apName: string
	publishes: readonly PublishedAddress[]
}
