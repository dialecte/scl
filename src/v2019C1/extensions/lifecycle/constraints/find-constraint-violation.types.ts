import type * as Core from '@dialecte/core'

/** A detected violation: the constraint broken and the existing child it collides with. */
export type ConstraintViolation = {
	/** The violated constraint's name (e.g. `uniqueChildNameInBay`). */
	constraint: string
	/** The key fields the constraint compares (e.g. `['name']`). */
	fields: string[]
	/** The id of the existing sibling the candidate collides with. */
	offendingId: string
}

/** The uniqueness constraints a child is compared under, and the siblings it is compared with. */
export type ConstraintScope = {
	constraints: readonly Core.IdentityConstraint[]
	children: readonly Core.AnyTreeRecord[]
	/**
	 * The uuids the siblings' tuple references name that name an element the document holds: a sibling naming one of
	 * them has its names written from that element. Absent: none is known, every sibling is compared by its names.
	 */
	liveTargetUuids?: ReadonlySet<string>
}

/**
 * How a key field the element does not write is read: `stored`, the element is outside the constraint (what the engine's
 * output check reads today); `schema`, the field's schema fixed value or default (an absent `prefix` of a logical node
 * is `''`), as the schema reads it; a field with neither still leaves the element outside.
 */
export type FieldDefaults = 'stored' | 'schema'
