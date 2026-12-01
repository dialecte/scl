/** A fixture document, as its XML text. */
export type FixtureXmlParams = { xml: string }

/** A qualified name split at its prefix (`''` for none), with the namespace that prefix binds (`''` for none). */
export type FixtureQualifiedName = {
	readonly name: string
	readonly prefix: string
	readonly local: string
	readonly uri: string
}

/** An attribute of a fixture root: its qualified name, the namespace its prefix binds, its decoded value. */
export type FixtureRootAttribute = FixtureQualifiedName & { readonly value: string }

/**
 * A document's root element, read from its start tag: its qualified name split at the prefix (`''` for none), its
 * namespace, and its attributes, each with the namespace its prefix binds (`''` for an unprefixed one).
 */
export type FixtureRoot = FixtureQualifiedName & {
	attributes: readonly FixtureRootAttribute[]
}
