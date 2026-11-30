/** The control blocks naming a data set by `datSet` that carry a configuration revision. */
export const CONF_REV_CONTROL_TAG_NAMES = [
	'ReportControl',
	'GSEControl',
	'SampledValueControl',
] as const

/** `CONF_REV_CONTROL_TAG_NAMES` as a set, to test a tag read from a record. */
export const CONF_REV_CONTROL_TAGS: ReadonlySet<string> = new Set(CONF_REV_CONTROL_TAG_NAMES)
