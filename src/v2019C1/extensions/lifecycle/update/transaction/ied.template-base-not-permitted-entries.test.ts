import baseDs1XcbrPtrc from './fixtures/icd-p1-version-1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import icdVersion2Ds1WithoutServices from './fixtures/icd-p1-version-2-ds1-holding-the-xcbr1-and-ptrc1-entries-without-services.xml?raw'
import isdPositionsRevision2 from './fixtures/isd-template-of-a-bay-controller-positions-holding-two-entries-revision-2.xml?raw'
import isdPositionsBase from './fixtures/isd-template-of-a-bay-controller-positions-holding-two-entries.xml?raw'
import projectNorthBcu1 from './fixtures/project-north-with-an-own-lnode-of-line-protection-bound-to-no-ied.xml?raw'
import projectWestDs1OnlyXcbr from './fixtures/project-west-with-bay1-p1-ds1-holding-only-the-xcbr1-entry.xml?raw'
import { notPermittedNodes } from './ied-not-permitted-test-steps'
import {
	atSuggestedAction,
	iedNamed,
	openDocument,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type EntryCase = SclTest.BaseXmlTestCase & {
	/** The tags of the nodes the report puts back as not permitted. */
	expectedNotPermitted: string[]
}

// A fixed data set the project cut down to one entry: the entry it deleted is the device's, put back and said not
// permitted when the file is a device tool's (an ICD, an IID); an ISD's is put back, not said not permitted.
describe('tx.lifecycle.apply - a fixed data set the project deleted an entry of, by the kind of file', () => {
	const testCases: SclTest.TestCases<EntryCase> = {
		'DS1 holding only the XCBR1 entry, a fixed DS1 → the PTRC1 entry added again, said not permitted':
			{
				sourceXml: icdVersion2Ds1WithoutServices,
				targetXml: projectWestDs1OnlyXcbr,
				expectedNotPermitted: ['FCDA'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0/default:DataSet[@name="DS1"][count(default:FCDA)=2]/default:FCDA[@lnClass="PTRC"][@doName="Beh"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<EntryCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseDs1XcbrPtrc,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(notPermittedNodes(report)).toEqual(testCase.expectedNotPermitted)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The same for an ISD template: its IED is not a device tool's, so the entry the project deleted from the fixed data set
// is put back as the template has it, and not said not permitted.
describe('tx.lifecycle.apply - a fixed data set the project deleted an entry of, an ISD template updated given its base', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'Positions holding one of its two entries, a fixed data set, revision 2 of the template, revision 1 as its base → the second entry added again, not said not permitted':
			{
				sourceXml: isdPositionsRevision2,
				targetXml: projectNorthBcu1,
				expectedQueries: [
					'//default:IED[@name="BCU1"]//default:DataSet[@name="Positions"][count(default:FCDA)=2][default:FCDA[@lnClass="CSWI"][@doName="Pos"]]/default:FCDA[@lnClass="LPHD"][@doName="Proxy"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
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
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			baseQuery,
			ref: await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' }),
			anchor: await projectRoot(target.query),
			scenario: 'template',
			targetInstance: await iedNamed({ query: target.query, name: 'BCU1' }),
		} as const
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(notPermittedNodes(report)).toEqual([])
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
