import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectNorthWithFixBcu1 from './fixtures/project-north-with-bcu1-holding-the-fix-engineering-right.xml?raw'
import projectWestWithDataflowBay1 from './fixtures/project-west-with-bay1-p1-holding-the-dataflow-engineering-right.xml?raw'
import projectWestWithFixBay1 from './fixtures/project-west-with-bay1-p1-holding-the-fix-engineering-right.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type RefusalCase = SclTest.BaseXmlTestCase & {
	sourceFileName: string
	fileType: 'ICD' | 'ISD'
	/** The record id of the project IED the update starts from. */
	updates: string
	expected: { key: string | undefined; meta: Record<string, unknown> | undefined }
}

// An IED holding the fix or the dataflow engineering right is frozen in this project: fix, another project's IED; dataflow,
// its data flow engineered by another project until it comes back. An update of it is refused before anything is read
// further, and the document stays as it was.
describe('tx.lifecycle.update.ied - an update of an IED frozen by its engineering right', () => {
	const testCases: SclTest.TestCases<RefusalCase> = {
		'BAY1_P1 holding the fix engineering right, version 2 of its ICD → refused OPTION_NOT_AVAILABLE (engRight fix), BAY1_P1 unchanged':
			{
				// BAY1_P1 (engRight fix) was placed from version 1; version 2 drops PTRC1 and gains PTOC1
				sourceXml: icdVersion2,
				targetXml: projectWestWithFixBay1,
				sourceFileName: 'P1.icd',
				fileType: 'ICD',
				updates: 'bay1-p1',
				expected: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'engRight', value: 'fix', reason: 'ied-frozen' },
				},
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@engRight="fix"][@configVersion="1"][@templateUuid="a2000000-0000-4000-8000-000000000001"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
		'BCU1 holding the fix engineering right, a revision of its template ISD → refused OPTION_NOT_AVAILABLE (engRight fix), BCU1 unchanged':
			{
				// BCU1 (engRight fix) was placed from the first revision; the revision drops PTRC1 and gains RREC1
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthWithFixBcu1,
				sourceFileName: 'BCU_Template.isd',
				fileType: 'ISD',
				updates: 'bcu1',
				expected: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'engRight', value: 'fix', reason: 'ied-frozen' },
				},
				expectedQueries: [
					'/default:SCL/default:IED[@name="BCU1"][@engRight="fix"]//default:LN[@lnClass="PTRC"][@uuid="b0000000-0000-4000-8000-000000000024"]',
				],
				unexpectedQueries: ['//default:IED[@name="BCU1"]//default:LN[@lnClass="RREC"]'],
			},
		'BAY1_P1 holding the dataflow engineering right, version 2 of its ICD → refused OPTION_NOT_AVAILABLE (engRight dataflow), BAY1_P1 unchanged':
			{
				// BAY1_P1 (engRight dataflow) was placed from version 1; version 2 drops PTRC1 and gains PTOC1
				sourceXml: icdVersion2,
				targetXml: projectWestWithDataflowBay1,
				sourceFileName: 'P1.icd',
				fileType: 'ICD',
				updates: 'bay1-p1',
				expected: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'engRight', value: 'dataflow', reason: 'ied-frozen' },
				},
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@engRight="dataflow"][@configVersion="1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
	}

	async function act(params: SclTest.ActParams<RefusalCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: testCase.sourceFileName,
		})
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const outcome = await target
			.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef,
					anchor,
					fileType: testCase.fileType,
					targetInstance: { tagName: 'IED', id: testCase.updates },
				})
			})
			.then(
				() => ({ key: undefined, meta: undefined }),
				function refusalOf(error: unknown) {
					const refusal = toDialecteError(error)
					return { key: refusal?.key, meta: refusal?.meta }
				},
			)
		expect(outcome).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
