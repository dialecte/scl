import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Header2 from './fixtures/icd-p1-version-2-xcbr1-setting-2-header-version-2.xml?raw'
import projectWestSetting1 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const SOURCE_FILES = '//default:IED[@name="BAY1_P1"]/default:IEDSourceFiles'

// The file the IED now holds is the last of its source files: the one the consumer asks for as the base next time.
describe('tx.lifecycle.apply - the revision an IED update records', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'version 2 changing the setting, given version 1, every group left out → setting stays, version 2 recorded last':
			{
				sourceXml: icdVersion2Header2,
				targetXml: projectWestSetting1,
				expectedQueries: [
					`${SOURCE_FILES}[count(default:SclFileReference)=2]/default:SclFileReference[last()][@fileType="ICD"][@fileName="P1.icd"][@version="2"][@revision="A"]`,
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"][default:Val="1"]',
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
		const declined: DecisionMap = new Map(
			report.instances
				.flatMap((instance) => instance.groups)
				.map((group) => [group.id, 'skip'] as const),
		)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: declined } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
