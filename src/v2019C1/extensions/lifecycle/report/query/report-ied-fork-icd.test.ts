import oldVersion1 from '../../integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import oldVersion2 from '../../integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import oldOtherManufacturer from '../../integration/ied/fixtures/icd-p1-2007-b-4-version-2-of-another-manufacturer.xml?raw'
import oldWithSubstation from '../../integration/ied/fixtures/icd-p1-2007-b-4-version-2-with-a-substation-template.xml?raw'
import currentVersion1 from '../../integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import currentVersion2 from '../../integration/ied/fixtures/icd-p1-current-edition-version-2-gaining-lphd1-a-faster-bus-and-another-address.xml?raw'
import currentNamingOnlyItsIed from '../../integration/ied/fixtures/icd-p1-current-edition-version-2-naming-only-its-file-and-its-ied.xml?raw'
import currentOtherFile from '../../integration/ied/fixtures/icd-p1-current-edition-version-2-of-another-file.xml?raw'
import { listGroups } from '../../integration/integration-helpers'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { openIcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type IcdReportCase = SclTest.BaseXmlTestCase & {
	/** The other version of the open ICD. */
	otherXml: string
	/** The scenario the report is asked with. */
	scenario: 'fork' | 'template'
	/** The report: the groups of each instance, how each instance was found, the warning codes; or the refusal. */
	expected: unknown
}

describe('query.lifecycle.report - a fork of another version of the open ICD', () => {
	const testCases: SclTest.TestCases<IcdReportCase> = {
		// version 2 of the file of version 1: LPHD1 gained, the bus and the address changed
		'v1 open, v2 of the same file → the LN gained by the IED, the bus and the address in the Communication':
			{
				sourceXml: currentVersion1,
				otherXml: currentVersion2,
				scenario: 'fork',
				expected: {
					instances: [{ groups: ['added LN'] }, { groups: ['modified BitRate', 'modified P'] }],
					warnings: [],
				},
			},
		// the Header of the other file names another file
		'v2 of another file → refused NOT_A_VERSION_OF_FILE': {
			sourceXml: currentVersion1,
			otherXml: currentOtherFile,
			scenario: 'fork',
			expected: { refused: 'NOT_A_VERSION_OF_FILE' },
		},
		// the other version names its Header and its IED only: its access point, device and nodes carry minted uuids
		'v2 naming only its file and its IED → the same changes, no reference left unresolved': {
			sourceXml: currentVersion1,
			otherXml: currentNamingOnlyItsIed,
			scenario: 'fork',
			expected: {
				instances: [{ groups: ['added LN'] }, { groups: ['modified BitRate'] }],
				warnings: ['element-paired-by-key'],
			},
		},
		// 2007 B 4, no uuid: the elements pair by their keys, the device names the version
		'no uuid, an edition without file identity, the same device → only the changes, keys paired, version not proven':
			{
				sourceXml: oldVersion1,
				otherXml: oldVersion2,
				scenario: 'fork',
				expected: {
					instances: [
						{ groups: ['added LN'], correlation: 'started-from' },
						{ groups: ['modified BitRate'] },
					],
					warnings: ['keys-paired', 'version-not-proven'],
				},
			},
		// the same 2007 B 4 file twice: no change, the version still unproven; the same bytes hold the same uuids, so the
		// IED is found by its uuid, its elements paired by uuid, no key read
		'no uuid, the identical file → no group, version not proven': {
			sourceXml: oldVersion1,
			otherXml: oldVersion1,
			scenario: 'fork',
			expected: {
				instances: [{ groups: [] }, { groups: [] }],
				warnings: ['version-not-proven'],
			},
		},
		// the device of the other file is made by OTHER
		'no uuid, another manufacturer → refused NOT_A_VERSION_OF_FILE': {
			sourceXml: oldVersion1,
			otherXml: oldOtherManufacturer,
			scenario: 'fork',
			expected: { refused: 'NOT_A_VERSION_OF_FILE' },
		},
		// a Substation TEMPLATE the fork does not place
		'the other version carries a process part → warned, not placed': {
			sourceXml: oldVersion1,
			otherXml: oldWithSubstation,
			scenario: 'fork',
			expected: {
				instances: [{ groups: [], correlation: 'started-from' }, { groups: [] }],
				warnings: ['keys-paired', 'process-section-not-placed', 'version-not-proven'],
			},
		},
		// an ICD is the vendor's own: no template of its IED
		'the template scenario on an open ICD → refused TARGET_INSTANCE_REQUIRED, an ICD is no template of its IED':
			{
				sourceXml: oldVersion1,
				otherXml: oldVersion2,
				scenario: 'template',
				expected: { refused: 'TARGET_INSTANCE_REQUIRED' },
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<IcdReportCase>): Promise<void> {
		const { open, sourceQuery, ref, targetInstance, anchor } = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const outcome = await open.query.lifecycle
			.report({
				verb: 'ied',
				scenario: testCase.scenario,
				sourceQuery,
				ref,
				anchor,
				targetInstance,
			})
			.then(
				(report) => ({
					instances: report.instances.map((instance) => ({
						groups: listGroups({ ...report, instances: [instance] }),
						...(instance.correlation ? { correlation: instance.correlation } : {}),
					})),
					warnings: [...new Set((report.warnings ?? []).map((warning) => warning.code))].sort(),
				}),
				(error: unknown) => ({ refused: toDialecteError(error)?.key }),
			)
		expect(outcome).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('query.lifecycle.report - a fork on an open ICD, every change to be decided', () => {
	const testCases: SclTest.TestCases<IcdReportCase> = {
		// version 2 of the file of version 1: LPHD1 gained, the bus and the address changed
		'v2 of the same file → every group needs a decision': {
			sourceXml: currentVersion1,
			otherXml: currentVersion2,
			scenario: 'fork',
			expected: {
				decisionPolicy: 'every-change',
				groups: ['added LN', 'modified BitRate', 'modified P'],
				noDefault: [true, true, true],
			},
		},
	}

	async function act({ project, testCase }: SclTest.ActParams<IcdReportCase>): Promise<void> {
		const { open, sourceQuery, ref, targetInstance, anchor } = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const outcome = await open.query.lifecycle
			.report({
				verb: 'ied',
				scenario: testCase.scenario,
				sourceQuery,
				ref,
				anchor,
				targetInstance,
				decisionPolicy: 'every-change',
			})
			.then(
				(report) => ({
					decisionPolicy: report.decisionPolicy,
					groups: listGroups(report),
					noDefault: report.instances
						.flatMap((instance) => instance.groups)
						.map((group) => group.requiresDecision === 'no-default'),
				}),
				(error: unknown) => ({ refused: toDialecteError(error)?.key }),
			)
		expect(outcome).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
