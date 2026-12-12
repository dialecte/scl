import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Gaining from './fixtures/icd-p1-version-2-setting-2-xcbr-type-gaining-a-do.xml?raw'
import icdVersion3 from './fixtures/icd-p1-version-3-as-version-2.xml?raw'
import projectWestSetting7 from './fixtures/project-west-with-bay1-p1-xcbr1-prefixed-q9-setting-7-without-lgos2.xml?raw'
import { textItems } from './ied-not-permitted-test-steps'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { TextItem } from './ied-not-permitted-test-steps.types'
import type { TemplateBaseUpdateParams } from './ied-template-base-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type NextUpdateCase = SclTest.BaseXmlTestCase & {
	/** The texts of the report of the next update. */
	expectedTexts: TextItem[]
}

// An update that kept the project's conflict and declined every group still leaves the IED on the newer version's
// lineage and history: the next update, given that version as its base, finds the project's setting as its own change.
describe('query.lifecycle.report - the update after one that kept a conflict and declined every group', () => {
	const testCases: SclTest.TestCases<NextUpdateCase> = {
		'setting 7 kept against version 2, then version 3 as version 2 given version 2 → 7 kept as the project change, no conflict':
			{
				sourceXml: icdVersion3,
				targetXml: projectWestSetting7,
				expectedTexts: [
					{ list: 'kept', before: '7', after: '2', base: '2', reason: 'project-change' },
				],
			},
	}

	/** The first update: the conflict kept on the IED, every group declined. */
	async function declineVersion2(params: TemplateBaseUpdateParams): Promise<void> {
		const { target } = params
		const lifecycle = await templateBaseUpdate(params)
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
	}

	async function act(params: SclTest.ActParams<NextUpdateCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await declineVersion2({
			project,
			target,
			sourceXml: icdVersion2Gaining,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		const next = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: icdVersion2Gaining,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(next))
		expect(report.summary.undecided).toBeUndefined()
		expect(textItems(report)).toEqual(testCase.expectedTexts)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
