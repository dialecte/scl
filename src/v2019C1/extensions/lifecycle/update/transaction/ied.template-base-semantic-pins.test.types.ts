import type { DiffChange } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** A group of a report as a pin records it: what it does, the tag it names, what it waits for, which element it is. */
export type RecordedGroup = {
	change: DiffChange
	tagName: string
	requiresDecision: string | undefined
	/** `prefix|lnClass|inst|name` of the element the group names, the empty ones blank. */
	identity: string
}
