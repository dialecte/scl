/**
 * What a reference cut of an IED placed from a file tells (`planReferences` on the IED families): an input left out,
 * one written without its source or lacking what a later binding needs, one kept bound to an IED the project holds, a
 * receiver or report client left out, an entry or a supervision naming an IED the project does not hold.
 */
export const PLACEMENT_CUT_WARNING_CODES = [
	'input-removed',
	'input-unbound',
	'input-incomplete',
	'input-bound-outside',
	'ied-reference-left-out',
	'ied-reference-dangling',
	'supervision-source-absent',
] as const
