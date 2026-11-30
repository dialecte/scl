/** The attributes naming each element an object reference value may name: a change of one of them moves the values. */
export const OBJECT_REFERENCE_NAMING_ATTRIBUTES: ReadonlyMap<string, readonly string[]> = new Map([
	['IED', ['name']],
	['LDevice', ['inst', 'ldName']],
	['LN', ['prefix', 'lnClass', 'inst']],
	['GSEControl', ['name']],
	['SampledValueControl', ['name']],
	['ReportControl', ['name']],
	['LogControl', ['name']],
])

/** The element holding a value. */
export const VALUE_TAG = 'Val'
