import type { KeptAttributeReason } from './diff.types'

/** The kind of value the system tool may set, whatever the IED's import flag says. */
export const SETTABLE_VALUE_KIND = 'Set'

/** The basic type of a data attribute whose value is one of the values of an enumeration type. */
export const ENUMERATED_BASIC_TYPE = 'Enum'

/** The reasons of a kept item the consumer may take over or keep: the project's edit of a device's part, or a conflict. */
export const DECIDABLE_REASONS: ReadonlySet<KeptAttributeReason> = new Set<KeptAttributeReason>([
	'not-permitted',
	'changed-on-both-sides',
])
