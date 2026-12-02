import oldWithoutIdentity from '../integration/ied/fixtures/icd-p1-2007-b-4-version-1-without-manufacturer-and-type.xml?raw'
import oldVersion1 from '../integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import oldVersion2 from '../integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import oldOtherManufacturer from '../integration/ied/fixtures/icd-p1-2007-b-4-version-2-of-another-manufacturer.xml?raw'
import oldOtherType from '../integration/ied/fixtures/icd-p1-2007-b-4-version-2-of-another-product-type.xml?raw'
import currentVersion1 from '../integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import currentVersion2 from '../integration/ied/fixtures/icd-p1-current-edition-version-2-gaining-lphd1-a-faster-bus-and-another-address.xml?raw'
import currentItsIedOfAnotherUuid from '../integration/ied/fixtures/icd-p1-current-edition-version-2-its-ied-of-another-uuid.xml?raw'
import currentOtherFile from '../integration/ied/fixtures/icd-p1-current-edition-version-2-of-another-file.xml?raw'
import currentSameDevice from '../integration/ied/fixtures/icd-p1-current-edition-version-2-of-the-same-device-without-element-uuids.xml?raw'

import { describe, expect } from 'vitest'

import { openIcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type IcdForkCase = SclTest.BaseXmlTestCase & {
	/** The other version of the open ICD. */
	otherXml: string
	expected: unknown
}

describe('query.lifecycle.scenarioOf.ied - an update of the IED of an open ICD', () => {
	const testCases: SclTest.TestCases<IcdForkCase> = {
		// version 2 of the file of version 1: the same Header uuid and the same IED uuid, LPHD1 gained
		'the other version of the same file → fork of the same file': {
			sourceXml: currentVersion1,
			otherXml: currentVersion2,
			expected: { scenario: 'fork', sameFile: true },
		},
		// another file whose IED carries the uuid of version 1's: the Header names it
		'a file of another Header uuid → refused NOT_A_VERSION_OF_FILE other-file': {
			sourceXml: currentVersion1,
			otherXml: currentOtherFile,
			expected: {
				refused: expect.objectContaining({
					code: 'NOT_A_VERSION_OF_FILE',
					reason: 'other-file',
					meta: {
						reason: 'other-file',
						fileUuid: 'f0000000-0000-4000-8000-000000000001',
						otherFileUuid: 'f0000000-0000-4000-8000-000000000002',
					},
				}),
			},
		},
		// the same file whose IED carries another uuid: an ICD holds one IED, the open one is the other's
		'the same file whose IED carries another uuid → fork, the open ICD’s one IED started from': {
			sourceXml: currentVersion1,
			otherXml: currentItsIedOfAnotherUuid,
			expected: { scenario: 'fork', sameFile: true, correlation: 'started-from' },
		},
		// 2007 B 4 files, no uuid anywhere: the device (ACME P1) is all that names the file
		'a version with no uuid of an edition without file identity, the same device → fork, started from':
			{
				sourceXml: oldVersion1,
				otherXml: oldVersion2,
				expected: { scenario: 'fork', sameFile: false, correlation: 'started-from' },
			},
		// the older ICD's Header uuid is minted on import: the file the newer one names proves nothing, the device does
		'a 2007 C 5 version naming its file onto an older ICD, the same device → fork, started from': {
			sourceXml: oldVersion1,
			otherXml: currentSameDevice,
			expected: { scenario: 'fork', sameFile: false, correlation: 'started-from' },
		},
		// the device of the other file is made by OTHER
		'an older edition, another manufacturer → refused other-device': {
			sourceXml: oldVersion1,
			otherXml: oldOtherManufacturer,
			expected: {
				refused: expect.objectContaining({
					code: 'NOT_A_VERSION_OF_FILE',
					reason: 'other-device',
					meta: {
						reason: 'other-device',
						manufacturer: 'ACME',
						otherManufacturer: 'OTHER',
						type: 'P1',
						otherType: 'P1',
					},
				}),
			},
		},
		// the device of the other file is of type P2
		'an older edition, another product type → refused other-device': {
			sourceXml: oldVersion1,
			otherXml: oldOtherType,
			expected: {
				refused: expect.objectContaining({
					code: 'NOT_A_VERSION_OF_FILE',
					reason: 'other-device',
					meta: {
						reason: 'other-device',
						manufacturer: 'ACME',
						otherManufacturer: 'ACME',
						type: 'P1',
						otherType: 'P2',
					},
				}),
			},
		},
		// no manufacturer, no type: nothing names the device
		'an older edition, neither manufacturer nor type on either side → refused other-device': {
			sourceXml: oldWithoutIdentity,
			otherXml: oldWithoutIdentity,
			expected: {
				refused: expect.objectContaining({
					code: 'NOT_A_VERSION_OF_FILE',
					reason: 'other-device',
					meta: { reason: 'other-device' },
				}),
			},
		},
	}

	async function act({ project, testCase }: SclTest.ActParams<IcdForkCase>): Promise<void> {
		const { open, sourceQuery, ref, targetInstance } = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const answer = await open.query.lifecycle.scenarioOf.ied({ sourceQuery, ref, targetInstance })
		expect(answer).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('query.lifecycle.scenarioOf.ied - the IED of another ICD placed into an open ICD', () => {
	const testCases: SclTest.TestCases<IcdForkCase> = {
		// an ICD holds exactly one IED: the open one holds it
		'no IED of the open ICD updated → refused, an ICD holds one IED': {
			sourceXml: currentVersion1,
			otherXml: currentOtherFile,
			expected: {
				refused: expect.objectContaining({
					code: 'OPTION_NOT_AVAILABLE',
					reason: 'target-holds-one-ied',
				}),
			},
		},
	}

	async function act({ project, testCase }: SclTest.ActParams<IcdForkCase>): Promise<void> {
		const { open, sourceQuery, ref } = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const answer = await open.query.lifecycle.scenarioOf.ied({ sourceQuery, ref })
		expect(answer).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
