import { compareDeviceIdentity, compareFileIdentity } from './file-identity'
import oldWithoutIdentity from './integration/ied/fixtures/icd-p1-2007-b-4-version-1-without-manufacturer-and-type.xml?raw'
import oldVersion1 from './integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import oldOtherManufacturer from './integration/ied/fixtures/icd-p1-2007-b-4-version-2-of-another-manufacturer.xml?raw'
import oldOtherType from './integration/ied/fixtures/icd-p1-2007-b-4-version-2-of-another-product-type.xml?raw'
import currentVersion1 from './integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import currentVersion2 from './integration/ied/fixtures/icd-p1-current-edition-version-2-gaining-lphd1-a-faster-bus-and-another-address.xml?raw'
import currentOtherFile from './integration/ied/fixtures/icd-p1-current-edition-version-2-of-another-file.xml?raw'
import currentSameDevice from './integration/ied/fixtures/icd-p1-current-edition-version-2-of-the-same-device-without-element-uuids.xml?raw'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { DeviceIdentityComparison, FileIdentity } from './file-identity.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const FILE_UUID = 'f0000000-0000-4000-8000-000000000002'
const OTHER_FILE_UUID = 'f0000000-0000-4000-8000-000000000009'

/** A file whose Header names it. */
const namedFile = /* xml */ `
	<SCL ${ns} ${id}="open-root">
		<Header id="isd_bcu1" uuid="${FILE_UUID}" version="1" revision="A"/>
	</SCL>
`

/** Another version of that file: the same Header uuid, another revision. */
const sameFileOtherRevision = /* xml */ `
	<SCL ${ns} ${id}="other-root">
		<Header id="isd_bcu1" uuid="${FILE_UUID}" version="1" revision="B"/>
	</SCL>
`

/** Another file: another Header uuid. */
const otherFile = /* xml */ `
	<SCL ${ns} ${id}="other-root">
		<Header id="isd_bcu1" uuid="${OTHER_FILE_UUID}" version="1" revision="A"/>
	</SCL>
`

/** An open document with no Header either. */
const unnamedFile = /* xml */ `
	<SCL ${ns} ${id}="open-root">
		<!-- no Header -->
	</SCL>
`

/** A document with no Header at all. */
const noHeader = /* xml */ `
	<SCL ${ns} ${id}="other-root">
		<!-- no Header -->
	</SCL>
`

type TestCase = SclTest.BaseXmlTestCase & { expected: FileIdentity }

// Two documents are one file when both Headers name the same file uuid; a Header naming none names no file.
describe('compareFileIdentity - whether two documents are versions of one file', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'both Headers name the same file -> sameFile true, both uuids': {
			sourceXml: sameFileOtherRevision,
			targetXml: namedFile,
			expected: { fileUuid: FILE_UUID, otherFileUuid: FILE_UUID, sameFile: true },
		},
		'the Headers name different files -> sameFile false': {
			sourceXml: otherFile,
			targetXml: namedFile,
			expected: { fileUuid: FILE_UUID, otherFileUuid: OTHER_FILE_UUID, sameFile: false },
		},
		'a document without Header -> sameFile false, its uuid absent': {
			sourceXml: noHeader,
			targetXml: namedFile,
			expected: { fileUuid: FILE_UUID, otherFileUuid: undefined, sameFile: false },
		},
		'neither document has a Header -> sameFile false, both uuids absent': {
			sourceXml: noHeader,
			targetXml: unnamedFile,
			expected: { fileUuid: undefined, otherFileUuid: undefined, sameFile: false },
		},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const identity = await compareFileIdentity({ query: target.query, otherQuery: source.query })
		expect(identity).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type DeviceCase = SclTest.BaseXmlTestCase & {
	expected: Pick<DeviceIdentityComparison, 'sameDevice' | 'ownIdentity'>
}

// Two device files are one device by their file uuids when both editions give one (2007 C 5 on), else by the manufacturer
// and the type of their IED, at least one of them given.
describe('compareDeviceIdentity - whether two device files describe one device', () => {
	const testCases: SclTest.TestCases<DeviceCase> = {
		'both name the same file → the same device, by file identity': {
			sourceXml: currentVersion2,
			targetXml: currentVersion1,
			expected: { sameDevice: true, ownIdentity: true },
		},
		'both name different files → not the same device, whatever the IEDs describe': {
			sourceXml: currentOtherFile,
			targetXml: currentVersion1,
			expected: { sameDevice: false, ownIdentity: true },
		},
		'a 2007 C 5 file naming its file against an older one of the same manufacturer and type → the same device, by the IED':
			{
				sourceXml: currentSameDevice,
				targetXml: oldVersion1,
				expected: { sameDevice: true, ownIdentity: false },
			},
		'older files of another manufacturer → not the same device': {
			sourceXml: oldOtherManufacturer,
			targetXml: oldVersion1,
			expected: { sameDevice: false, ownIdentity: false },
		},
		'older files of another type → not the same device': {
			sourceXml: oldOtherType,
			targetXml: oldVersion1,
			expected: { sameDevice: false, ownIdentity: false },
		},
		'older files naming neither manufacturer nor type → not the same device, nothing proves it': {
			sourceXml: oldWithoutIdentity,
			targetXml: oldWithoutIdentity,
			expected: { sameDevice: false, ownIdentity: false },
		},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<DeviceCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const { sameDevice, ownIdentity } = await compareDeviceIdentity({
			query: target.query,
			otherQuery: source.query,
		})
		expect({ sameDevice, ownIdentity }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
