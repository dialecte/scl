/**
 * The function layer's SATELLITE container tags: elements that live OUTSIDE the
 * function subtree but reference back into it and therefore travel with the
 * function. The function layer OWNS this list explicitly —
 * satellites are a per-layer concern, not a generic engine data hook.
 *
 * v1 = FunctionCategory (via `FunctionCatRef`). Variable / BehaviorDescription
 * are planned satellites (see the layer checklist) and will be added here with
 * their own clone handlers.
 */
export const FUNCTION_SATELLITE_CONTAINERS = ['FunctionCategory'] as const

/** The roles a function is allocated to (via `FunctionRef`): a copied function joins each one holding the original. */
export const FUNCTION_ROLE_CONTAINERS = ['AllocationRole'] as const

/** What a copy inside one document reports with the function it copies: its categories and its roles. */
export const COPIED_FUNCTION_SATELLITE_CONTAINERS = [
	...FUNCTION_SATELLITE_CONTAINERS,
	...FUNCTION_ROLE_CONTAINERS,
] as const

/** The reference each satellite container holds naming a function or a subfunction, by its `functionUuid`. */
export const FUNCTION_REFERENCE_BY_CONTAINER = {
	FunctionCategory: 'FunctionCatRef',
	AllocationRole: 'FunctionRef',
} as const satisfies Record<(typeof COPIED_FUNCTION_SATELLITE_CONTAINERS)[number], string>
