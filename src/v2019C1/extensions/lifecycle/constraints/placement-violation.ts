import { findViolationInScope } from './find-constraint-violation'
import { scopesTellingTargetsApart } from './names-follow-targets'

import type { ConstraintViolation } from './find-constraint-violation.types'
import type { PlacementViolationParams, ViolationInScopesParams } from './placement-violation.types'

/**
 * The first constraint of `scope` a placed `candidate` breaks, or `null`: each constraint compared without the siblings
 * a tuple reference tells apart by uuid (see {@link scopesTellingTargetsApart}), as the report and the commit read it.
 * Pure.
 */
export function placementViolation(params: PlacementViolationParams): ConstraintViolation | null {
	const { scope, tagName, candidate } = params
	const scopes = scopesTellingTargetsApart({ scope, tagName, candidate })
	return violationInScopes({ ...params, scopes })
}

/**
 * {@link placementViolation} on the scopes already told apart: a caller trying several values of an editable field
 * builds them once, since the uuid a tuple reference names does not change between the values. Pure.
 */
export function violationInScopes(params: ViolationInScopesParams): ConstraintViolation | null {
	const { scopes, candidate, excludeId, fieldDefaults } = params
	for (const constraintScope of scopes) {
		const violation = findViolationInScope({
			scope: constraintScope,
			candidate,
			excludeId,
			fieldDefaults,
		})
		if (violation) return violation
	}
	return null
}
