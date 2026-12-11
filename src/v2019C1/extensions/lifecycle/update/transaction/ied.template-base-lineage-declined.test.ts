import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Gaining from './fixtures/icd-p1-version-2-setting-2-xcbr-type-gaining-a-do.xml?raw'
import projectWestSetting7 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-7-without-lgos2.xml?raw'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const BAY1_P1_IED = '//default:IED[@name="BAY1_P1"]'

// Given the version the IED was placed from, the IED follows the newer version's lineage and records it whatever the
// groups decided: the project's conflict kept, every group of the update declined.
describe('tx.lifecycle.apply - an IED update given its base, the conflict kept and every group declined', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'setting 7 by the project, version 2 setting 2 and a new XCBR type → 7 kept, XCBR1 names the new uuid, version 2 recorded last':
			{
				sourceXml: icdVersion2Gaining,
				targetXml: projectWestSetting7,
				expectedQueries: [
					`${BAY1_P1_IED}//default:DAI[@name="setting"][default:Val="7"]`,
					`${BAY1_P1_IED}//default:LN[@lnClass="XCBR"][@inst="1"][@templateUuid="a2000000-0000-4000-8000-000000000007"]`,
					`${BAY1_P1_IED}/default:IEDSourceFiles[count(default:SclFileReference)=2]/default:SclFileReference[last()][@version="2"][@revision="A"]`,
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
		const resolution = { keep: [{ element: BAY1_P1 }] }
		const report = await reportOrFail(target.query.lifecycle.report({ ...lifecycle, resolution }))
		const declined: DecisionMap = new Map(
			report.instances
				.flatMap((instance) => instance.groups)
				.map((group) => [group.id, 'skip'] as const),
		)
		await target.transaction(async function applyDeclined(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { ...resolution, decisions: declined },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
