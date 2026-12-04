import { classifyElement } from './change-ownership'

import { describe, expect, test } from 'vitest'

import type { ClassifiedPart, ClassifyElementParams } from './change-ownership.types'

const classified: [string, ClassifyElementParams, ClassifiedPart][] = [
	[
		'a communication tag inside the IED section → the system tool, restricted to the communication',
		{ tagName: 'ConnectedAP', section: 'ied' },
		{ ownership: 'system-owned', restriction: 'communication' },
	],
	[
		'any tag of the communication section → the system tool, restricted to the communication',
		{ tagName: 'LN', section: 'communication' },
		{ ownership: 'system-owned', restriction: 'communication' },
	],
	[
		'a logical node binding of the process → the system tool, unrestricted',
		{ tagName: 'LNode', section: 'ied' },
		{ ownership: 'system-owned' },
	],
	[
		'a tag of the process section → the system tool, unrestricted',
		{ tagName: 'Substation', section: 'process' },
		{ ownership: 'system-owned' },
	],
	[
		'a registration of a data flow → the system tool, restricted to the data flow',
		{ tagName: 'IEDName', section: 'ied' },
		{ ownership: 'system-owned', restriction: 'data-flow' },
	],
	[
		'a logical node of the device → the device',
		{ tagName: 'LN', section: 'ied' },
		{ ownership: 'device-owned' },
	],
]

// Who owns an element by its tag and place: the system tool its own, the device the rest.
describe('classifyElement - the class of an element of an IED update', () => {
	test.each(classified)('%s', (_title, params, expected) => {
		expect(classifyElement(params)).toEqual(expected)
	})
})
