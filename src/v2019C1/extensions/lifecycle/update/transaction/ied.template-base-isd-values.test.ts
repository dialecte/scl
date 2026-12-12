import isdPositionsBase from './fixtures/isd-template-of-a-bay-controller-positions-holding-two-entries.xml?raw'
import projectNorthOpDlTmms150 from './fixtures/project-north-with-bcu1-ptoc1-op-dl-tmms-150.xml?raw'
import { textItems } from './ied-not-permitted-test-steps'
import { iedNamed, openDocument, reportOrFail } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { TextItem } from './ied-not-permitted-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

type IsdCase = SclTest.BaseXmlTestCase & {
	/** The texts of the report. */
	expectedTexts: TextItem[]
}

// The three-way comparison runs for every update given its base, an ISD template's as a device file's.
describe('query.lifecycle.report - a value of an IED placed from an ISD, given its base', () => {
	const testCases: SclTest.TestCases<IsdCase> = {
		'PTOC1 OpDlTmms set to 150 by the project, the ISD leaving it at 100 → 150 kept as the project change':
			{
				sourceXml: isdPositionsBase,
				targetXml: projectNorthOpDlTmms150,
				expectedTexts: [
					{ list: 'kept', before: '150', after: '100', base: '100', reason: 'project-change' },
				],
			},
	}

	async function act(params: SclTest.ActParams<IsdCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await openDocument({
			project,
			xml: testCase.sourceXml,
			fileName: 'BCU_Template.isd',
		})
		const baseQuery = await openDocument({
			project,
			xml: isdPositionsBase,
			fileName: 'BCU_Template_1.isd',
		})
		const ref = await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' })
		const anchor = await projectRoot(target.query)
		const targetInstance = await iedNamed({ query: target.query, name: 'BCU1' })
		const reported = target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			baseQuery,
			ref,
			anchor,
			scenario: 'template',
			targetInstance,
		})
		const report = await reportOrFail(reported)
		expect(textItems(report)).toEqual(testCase.expectedTexts)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
