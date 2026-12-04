import type { ConstraintScope, FieldDefaults } from './find-constraint-violation.types'
import type { IdentityCollisionInScopeParams } from './find-identity-collision.types'

/** What a placed element is compared with, to find the constraint it breaks. */
export type PlacementViolationParams = IdentityCollisionInScopeParams & {
	/** How a key field the element does not write is read (see `findViolationInScope`). Default: `stored`. */
	fieldDefaults?: FieldDefaults
}

/** What {@link violationInScopes} compares: the scopes a tuple reference's uuid already told apart, one per constraint. */
export type ViolationInScopesParams = Omit<PlacementViolationParams, 'scope' | 'tagName'> & {
	scopes: readonly ConstraintScope[]
}
