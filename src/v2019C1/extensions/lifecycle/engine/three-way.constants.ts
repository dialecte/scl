import type { ThreeWayView } from './three-way.types'

/** No value compared three ways: no base given, or none of its values the project may set. */
export const NO_THREE_WAY: ThreeWayView = {
	values: new Map(),
	groups: new Map(),
	attributes: new Map(),
	decisions: { ids: new Map() },
	undecided: new Set(),
}
