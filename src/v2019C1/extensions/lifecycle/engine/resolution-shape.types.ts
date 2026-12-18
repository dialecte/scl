/** What one field of a resolution takes: the words it lists in a refusal, and whether a value fits it. */
export type ResolutionField = {
	allowed: readonly string[]
	fits: (value: unknown) => boolean
}
