import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Ds1Fcda from './fixtures/icd-p1-version-2-ds1-gaining-an-fcda.xml?raw'
import icdVersion2Lgos1Beh from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import projectWestDeletedDs1 from './fixtures/project-west-with-bay1-p1-having-deleted-ds1-and-gcb1.xml?raw'
import projectWestFixedAndSettingSet from './fixtures/project-west-with-bay1-p1-xcbr1-fixed-and-setting-values-set-by-the-project.xml?raw'
import projectWestDeletedSettingDai from './fixtures/project-west-with-bay1-p1-xcbr1-setting-dai-deleted-by-the-project.xml?raw'
import { templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type UpdateIedCase = SclTest.BaseXmlTestCase & {
	/** What the update does with the project's edits of the device's parts. */
	resolution: Resolution
	/** The refusal key the update ends in, none: it is made. */
	expectedKey?: string
}

// No report to read decisions from: the update refuses what the consumer has not decided before it writes anything, and
// reads what only the device may change as the report does, from the device file's own values.
describe('tx.lifecycle.update.ied - the project edits of the device parts, given the base and no decisions', () => {
	const testCases: SclTest.TestCases<UpdateIedCase> = {
		'fixed set to 7 by the project, notPermitted decide, no take-over or keep → refused DECISION_REQUIRED, 7 and the rest of the update unwritten':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedAndSettingSet,
				resolution: { notPermitted: 'decide' },
				expectedKey: 'DECISION_REQUIRED',
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="7"]',
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"][default:Val="7"]',
				],
			},
		'fixed set to 7 by the project, notPermitted decide, the IED kept → made, 7 kept': {
			sourceXml: icdVersion2Lgos1Beh,
			targetXml: projectWestFixedAndSettingSet,
			resolution: { notPermitted: 'decide', keep: [{ element: BAY1_P1 }] },
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="7"]',
			],
		},
		'fixed set to 7 by the project, notPermitted apply → made, 1 written': {
			sourceXml: icdVersion2Lgos1Beh,
			targetXml: projectWestFixedAndSettingSet,
			resolution: {},
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="1"]',
			],
		},
		'DS1 and gcb1 deleted by the project, version 2 gaining an FCDA in DS1, notPermitted apply → made, DS1 added with both FCDAs':
			{
				sourceXml: icdVersion2Ds1Fcda,
				targetXml: projectWestDeletedDs1,
				resolution: {},
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"][count(default:FCDA)=2]',
				],
			},
		'DS1 and gcb1 deleted by the project, version 2 gaining an FCDA in DS1, notPermitted decide → refused DECISION_REQUIRED, nothing written':
			{
				sourceXml: icdVersion2Ds1Fcda,
				targetXml: projectWestDeletedDs1,
				resolution: { notPermitted: 'decide' },
				expectedKey: 'DECISION_REQUIRED',
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:DataSet'],
			},
		'the setting data attribute of XCBR1 deleted by the project, version 2 leaving it, notPermitted decide → made, stays deleted':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDeletedSettingDai,
				resolution: { notPermitted: 'decide' },
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"]'],
			},
	}

	async function act(params: SclTest.ActParams<UpdateIedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance, baseQuery } = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		let key: string | undefined
		await target.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update
				.ied({
					sourceQuery,
					iedRef: ref,
					anchor,
					fileType: 'ICD',
					targetInstance,
					baseQuery,
					...testCase.resolution,
				})
				.catch(function keyOf(error: unknown) {
					key = toDialecteError(error)?.key
				})
		})
		expect(key).toBe(testCase.expectedKey)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
