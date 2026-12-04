/** The name plate revision a change to a value of a functional constraint raises: setting values, configuration values. */
export const REVISION_OF_CONSTRAINT: ReadonlyMap<string, string> = new Map([
	['SE', 'paramRev'],
	['SP', 'paramRev'],
	['CF', 'valRev'],
])

/** What a change made in a configuration file adds to a revision. */
export const CONFIGURATION_FILE_REVISION_STEP = 10000

/** The tags of a logical node, of its name plate and of the logical device holding them. */
export const NAME_PLATE_TAGS = {
	logicalDevice: 'LDevice',
	logicalNodes: new Set(['LN0', 'LN']),
	logicalNodeZero: 'LN0',
	namePlate: 'NamPlt',
	object: 'DOI',
	attribute: 'DAI',
	value: 'Val',
} as const
