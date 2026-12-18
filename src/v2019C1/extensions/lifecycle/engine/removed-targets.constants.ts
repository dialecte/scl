import { CROSS_CUTTING_SATELLITE_CONTAINERS } from '@/v2019C1/extensions/lifecycle/cross-cutting/applied-satellites.constants'
import { APPLICATION_SATELLITE_LINKS } from '@/v2019C1/extensions/lifecycle/layers/application/satellites.constants'
import { FUNCTION_SATELLITE_CONTAINERS } from '@/v2019C1/extensions/lifecycle/layers/function/satellites.constants'

import type { SatelliteBackReference } from './removed-targets.types'

/** The tags of the satellites a reference of an instance names outward. */
export const SATELLITE_TARGET_TAGS: ReadonlySet<string> = new Set<string>([
	...APPLICATION_SATELLITE_LINKS.map((link) => link.targetTag),
	...FUNCTION_SATELLITE_CONTAINERS,
	...CROSS_CUTTING_SATELLITE_CONTAINERS,
])

/**
 * The references a satellite holds naming an element it serves (a category classifies functions, a role is allocated
 * functions, a variable applies to elements, a behaviour description binds logical nodes): a satellite holding one that
 * names an element of the instance was made for that instance.
 */
export const SATELLITE_BACK_REFERENCES: readonly SatelliteBackReference[] = [
	{ container: 'FunctionCategory', referenceTag: 'FunctionCatRef', uuidAttribute: 'functionUuid' },
	{ container: 'AllocationRole', referenceTag: 'FunctionRef', uuidAttribute: 'functionUuid' },
	{ container: 'Variable', referenceTag: 'VariableApplyTo', uuidAttribute: 'elementUuid' },
	{ container: 'BehaviorDescription', referenceTag: 'InputVar', uuidAttribute: 'lnodeUuid' },
	{ container: 'BehaviorDescription', referenceTag: 'OutputVar', uuidAttribute: 'lnodeUuid' },
]
