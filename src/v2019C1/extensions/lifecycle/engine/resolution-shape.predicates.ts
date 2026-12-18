import type { ResolutionField } from './resolution-shape.types'

/** The words a field takes when it is one of a list. */
export function oneOf(words: readonly string[]): ResolutionField {
	return { allowed: words, fits: (value) => (words as readonly unknown[]).includes(value) }
}

/** Whether a value names an element: a reference or a record. */
export function isElement(value: unknown): boolean {
	return isPlainObject(value)
}

/** Whether a value is an object that is neither null nor an array. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
