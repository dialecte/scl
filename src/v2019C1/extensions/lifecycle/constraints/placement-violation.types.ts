import type { FieldDefaults } from './find-constraint-violation.types'
import type { IdentityCollisionInScopeParams } from './find-identity-collision.types'

/** What a placed element is compared with, to find the constraint it breaks. */
export type PlacementViolationParams = IdentityCollisionInScopeParams & {
	/** How a key field the element does not write is read (see `findViolationInScope`). Default: `stored`. */
	fieldDefaults?: FieldDefaults
}
