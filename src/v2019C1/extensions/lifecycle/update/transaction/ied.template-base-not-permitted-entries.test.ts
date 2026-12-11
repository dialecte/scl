import baseDs1XcbrPtrc from './fixtures/icd-p1-version-1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import icdVersion2Ds1WithoutServices from './fixtures/icd-p1-version-2-ds1-holding-the-xcbr1-and-ptrc1-entries-without-services.xml?raw'
import projectWestDs1OnlyXcbr from './fixtures/project-west-with-bay1-p1-ds1-holding-only-the-xcbr1-entry.xml?raw'
import { notPermittedNodes } from './ied-not-permitted-test-steps'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type EntryCase = SclTest.BaseXmlTestCase & {
	/** The tags of the nodes the report puts back as not permitted. */
	expectedNotPermitted: string[]
}

// A fixed data set the project cut down to one entry: the entry it deleted is the device's, put back and said not
// permitted. (An update given a base is made from an ICD or an IID only: an ISD is placed as a fork, an SCD not at all.)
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
