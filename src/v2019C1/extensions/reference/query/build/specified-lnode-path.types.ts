/** What `specifiedLNodePath` takes. */
export type SpecifiedLNodePathParams = {
	/** The attributes of an LNode's `LNodeSpecNaming` (`sIedName`, `sLdInst`, `sPrefix`, `sLnClass`, `sLnInst`). */
	specifiedAttributes: Readonly<Record<string, string | undefined>>
	/** The class the path takes when the specified naming keeps none: absent, no path without `sLnClass`. */
	lnClass?: string
}
