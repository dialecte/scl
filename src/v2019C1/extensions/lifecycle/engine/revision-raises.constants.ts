import type { DataType } from '@dialecte/core'

/** What a change made in a configuration file adds to a revision. */
export const CONFIGURATION_FILE_REVISION_STEP = 10000

/** The tags holding the name plate of a logical node: the device, its logical nodes, the name plate object. */
export const REVISION_TAGS = {
	logicalDevice: 'LDevice',
	logicalNodes: new Set(['LN0', 'LN']),
	logicalNodeZero: 'LN0',
	namePlate: 'NamPlt',
} as const

/** The type of `paramRev` and `valRev`: `INT32` of the name plate (7-3), which is `xs:int`. */
export const REVISION_VALUE_TYPE: DataType = { builtin: 'int' }
