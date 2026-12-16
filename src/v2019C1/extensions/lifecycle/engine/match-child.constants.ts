/**
 * The attributes a vendor's `Private` of another namespace is paired by: its `type`. The trees walk through the SCL
 * `Private`, so a `Private` met in a pairing is a vendor's element, which the schema gives no key.
 */
export const VENDOR_PRIVATE_KEY_FIELDS: readonly string[] = ['type']

/**
 * The placeholders a source writing a path and no uuid pairs by that path first (the key only when it writes none): their
 * key (name and `pLN`) cannot tell two apart that name different resources. Every other keyed tag keeps its key first
 * (a data object's name beats the path its siblings share).
 */
export const PATH_FIRST_TAGS: ReadonlySet<string> = new Set(['SubscriberLNode', 'ControllingLNode'])
