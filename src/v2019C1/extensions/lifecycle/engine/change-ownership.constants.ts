/** The tools a part of an IED can belong to, in the order a union lists them. */
export const CHANGE_OWNERS = ['ied-tool', 'system-tool'] as const

/** What the IED's own tool may not change, in the order a union lists them. */
export const IED_TOOL_RESTRICTIONS = [
	'data-flow',
	'communication',
	'name',
	'referenced-data',
	'used-by-another-ied',
] as const
