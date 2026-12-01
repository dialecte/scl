import icdVersion2 from '../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2CarryingTheUuid from '../update/transaction/fixtures/icd-p1-version-2-its-ied-carrying-the-uuid-bay1-p1-names.xml?raw'
import projectWestWithDataflowBay1 from '../update/transaction/fixtures/project-west-with-bay1-p1-holding-the-dataflow-engineering-right.xml?raw'
import projectWest from '../update/transaction/fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type CorrelationCase = SclTest.BaseXmlTestCase & {
	/** The record id of the project IED the update starts from. */
	updates: string
	expected: unknown
}

// BAY1_P1 and BAY2_P1 were placed from version 1 of the ICD of device P1. BAY1_P1's lineage is the uuid one version 2
// file gives its IED; no other lineage of the project names an element of version 2.
describe('query.lifecycle.scenarioOf.ied - how the IED an update from an ICD starts from is found', () => {
	const testCases: SclTest.TestCases<CorrelationCase> = {
		'version 2 with no uuid, from BAY1_P1 → template, started from BAY1_P1': {
			// no lineage of the project names an element of version 2
			sourceXml: icdVersion2,
			targetXml: projectWest,
			updates: 'bay1-p1',
			expected: { scenario: 'template', sameFile: false, correlation: 'started-from' },
		},
		'version 2 whose IED carries the uuid BAY1_P1 names, from BAY1_P1 → template, by lineage': {
			// version 2's IED carries a2000000-...-0001, BAY1_P1's templateUuid
			sourceXml: icdVersion2CarryingTheUuid,
			targetXml: projectWest,
			updates: 'bay1-p1',
			expected: { scenario: 'template', sameFile: false, correlation: 'lineage' },
		},
		'version 2 whose IED carries the uuid BAY1_P1 names, from BAY2_P1 → template, started from BAY2_P1':
			{
				// version 2's IED carries BAY1_P1's lineage; BAY2_P1's names a version 1 import's
				sourceXml: icdVersion2CarryingTheUuid,
				targetXml: projectWest,
				updates: 'bay2-p1',
				expected: { scenario: 'template', sameFile: false, correlation: 'started-from' },
			},
		'version 2, from S1 (a specification IED) → refused TARGET_INSTANCE_REQUIRED no-instance': {
			// S1 carries a templateUuid, its only source file an ISD
			sourceXml: icdVersion2,
			targetXml: projectWest,
			updates: 's1',
			expected: {
				refused: expect.objectContaining({
					code: 'TARGET_INSTANCE_REQUIRED',
					reason: 'no-instance',
				}),
			},
		},
		'version 2, from BAY3_P1 (a copy of the device with no lineage) → refused TARGET_INSTANCE_REQUIRED no-lineage':
			{
				// BAY3_P1 lists an ICD as its source file and carries no templateUuid
				sourceXml: icdVersion2,
				targetXml: projectWest,
				updates: 'bay3-p1-copy',
				expected: {
					refused: expect.objectContaining({
						code: 'TARGET_INSTANCE_REQUIRED',
						reason: 'no-lineage',
					}),
				},
			},
		'version 2, from BAY1_P1 holding the dataflow engineering right → refused OPTION_NOT_AVAILABLE ied-frozen':
			{
				// BAY1_P1's data flow is engineered by another project: frozen here until it comes back
				sourceXml: icdVersion2,
				targetXml: projectWestWithDataflowBay1,
				updates: 'bay1-p1',
				expected: {
					refused: expect.objectContaining({
						code: 'OPTION_NOT_AVAILABLE',
						reason: 'ied-frozen',
						meta: { option: 'engRight', value: 'dataflow' },
					}),
				},
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<CorrelationCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		await expect(
			target.query.lifecycle.scenarioOf.ied({
				sourceQuery,
				ref,
				targetInstance: { tagName: 'IED', id: testCase.updates },
			}),
		).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
