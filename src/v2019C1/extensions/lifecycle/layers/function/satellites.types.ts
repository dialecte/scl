import type { COPIED_FUNCTION_SATELLITE_CONTAINERS } from './satellites.constants'

/** A container a function's satellite may be: a category classifying it, a role allocating it. */
export type FunctionSatelliteContainer = (typeof COPIED_FUNCTION_SATELLITE_CONTAINERS)[number]
