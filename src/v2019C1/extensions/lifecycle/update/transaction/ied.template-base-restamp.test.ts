import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2NewUuid from './fixtures/icd-p1-version-2-xcbr1-new-uuid.xml?raw'
import projectWestSetting1 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const XCBR1_OF_BAY1_P1 = '//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][@inst="1"]'

// Given the version the IED was placed from, every pair follows the newer version's uuids, even where the update
// writes nothing of the pair.
describe('tx.lifecycle.apply - the lineage of an IED update given its base', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'version 2 giving XCBR1 a new uuid, nothing else changed → the project XCBR1 names the new uuid':
			{
				sourceXml: icdVersion2NewUuid,
				targetXml: projectWestSetting1,
				expectedQueries: [
					`${XCBR1_OF_BAY1_P1}[@templateUuid="a2000000-0000-4000-8000-000000000007"]`,
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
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
