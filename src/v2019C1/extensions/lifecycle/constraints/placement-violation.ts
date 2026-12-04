import { findViolationInScope } from './find-constraint-violation'
import { scopesTellingTargetsApart } from './names-follow-targets'

import type { ConstraintViolation } from './find-constraint-violation.types'
import type { PlacementViolationParams } from './placement-violation.types'

/**
 * The first constraint of `scope` a placed `candidate` breaks, or `null`: each constraint compared without the siblings
 * a tuple reference tells apart by uuid (see {@link scopesTellingTargetsApart}), as the report and the commit read it.
 * Pure.
 */
export function placementViolation(params: PlacementViolationParams): ConstraintViolation | null {
	const { scope, tagName, candidate, excludeId, fieldDefaults } = params
	for (const constraintScope of scopesTellingTargetsApart({ scope, tagName, candidate })) {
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
