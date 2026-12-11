import type { NotPermittedEdits } from './not-permitted.types'

/** What the update puts back of the project's edits of parts only the device's tool may change: none when it is not one. */
export const NO_NOT_PERMITTED_EDITS: NotPermittedEdits = {
	rule: 'apply',
	deletions: new Set(),
	attributes: new Map(),
	values: new Map(),
	decisions: { ids: new Map() },
}
