import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import baseGroups from './fixtures/icd-p1-version-1-setting-groups.xml?raw'
import icdVersion2Setting2 from './fixtures/icd-p1-version-2-xcbr1-setting-2.xml?raw'
import projectWestSetting1 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const SETTING_OF_BAY1_P1 = '//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"]'

type IedTarget = Extract<LifecycleTarget, { verb: 'ied' }>

/** The update of the case given each base it may be reported or applied with. */
type Updates = { withBase: IedTarget; withoutBase: IedTarget; withOtherBase: IedTarget }

type BaseGuardCase = SclTest.BaseXmlTestCase & {
	/** The update the report is made for, and the one it is applied to. */
	reportedFor: (updates: Updates) => IedTarget
	appliedTo: (updates: Updates) => IedTarget
	/** The refusal key the apply ends in, none: it is made. */
	expectedKey?: string
	/** The field of the target the refusal names. */
	expectedField?: string
}

// A report is made against one base: an apply given another, or none where the report had one (or the reverse), is
// refused before anything is written, as a report applied to another target is.
describe('tx.lifecycle.apply - a report made with a base', () => {
	const testCases: SclTest.TestCases<BaseGuardCase> = {
		'report made with version 1, applied with version 1 → made': {
			sourceXml: icdVersion2Setting2,
			targetXml: projectWestSetting1,
			reportedFor: (updates) => updates.withBase,
			appliedTo: (updates) => updates.withBase,
			expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
		},
		'report made with version 1, applied without a base → refused REPORT_TARGET_MISMATCH on base, 1 stays':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				reportedFor: (updates) => updates.withBase,
				appliedTo: (updates) => updates.withoutBase,
				expectedKey: 'REPORT_TARGET_MISMATCH',
				expectedField: 'base',
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="1"]`],
			},
		'report made without a base, applied with version 1 → refused REPORT_TARGET_MISMATCH on base, 1 stays':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				reportedFor: (updates) => updates.withoutBase,
				appliedTo: (updates) => updates.withBase,
				expectedKey: 'REPORT_TARGET_MISMATCH',
				expectedField: 'base',
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="1"]`],
			},
		'report made with version 1, applied with another document as base → refused REPORT_TARGET_MISMATCH on base, 1 stays':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				reportedFor: (updates) => updates.withBase,
				appliedTo: (updates) => updates.withOtherBase,
				expectedKey: 'REPORT_TARGET_MISMATCH',
				expectedField: 'base',
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="1"]`],
			},
	}

	async function act(params: SclTest.ActParams<BaseGuardCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const common = { project, target, sourceXml: testCase.sourceXml, targetInstance: BAY1_P1 }
		const withBase = await templateBaseUpdate({ ...common, baseXml: baseP1 })
		const otherUpdate = await templateBaseUpdate({ ...common, baseXml: baseGroups })
		const withOtherBase = Object.assign({}, withBase, { baseQuery: otherUpdate.baseQuery })
		const { baseQuery, ...withoutBase } = withBase
		expect(baseQuery).toBeDefined()
		const updates: Updates = { withBase, withoutBase, withOtherBase }
		const report = await reportOrFail(target.query.lifecycle.report(testCase.reportedFor(updates)))
		let refusal: ReturnType<typeof toDialecteError>
		await target
			.transaction(async function applyTheReport(tx) {
				await tx.lifecycle.apply({
					...testCase.appliedTo(updates),
					report,
					resolution: { decisions: atSuggestedAction(report) },
				})
			})
			.catch(function refused(error: unknown) {
				refusal = toDialecteError(error)
			})
		expect(refusal?.key).toBe(testCase.expectedKey)
		expect(refusal?.meta?.field).toBe(testCase.expectedField)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type DirectUpdateCase = SclTest.BaseXmlTestCase & {
	/** The update the report is made for, and the one the direct `update.ied` is given. */
	reportedFor: (updates: Updates) => IedTarget
	updatedWith: (updates: Updates) => IedTarget
	/** The refusal key the update ends in, none: it is made. */
	expectedKey?: string
	/** The field of the target the refusal names. */
	expectedField?: string
}

// The same guard on the entry that reads no report through `apply`: `update.ied` given a report and another base.
describe('tx.lifecycle.update.ied - a report made with a base', () => {
	const testCases: SclTest.TestCases<DirectUpdateCase> = {
		'report made with version 1, given version 1 → made': {
			sourceXml: icdVersion2Setting2,
			targetXml: projectWestSetting1,
			reportedFor: (updates) => updates.withBase,
			updatedWith: (updates) => updates.withBase,
			expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
		},
		'report made with version 1, given another document as base → refused REPORT_TARGET_MISMATCH on base, nothing written':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				reportedFor: (updates) => updates.withBase,
				updatedWith: (updates) => updates.withOtherBase,
				expectedKey: 'REPORT_TARGET_MISMATCH',
				expectedField: 'base',
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="1"]`],
			},
		'report made with version 1, given no base → refused REPORT_TARGET_MISMATCH on base, nothing written':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				reportedFor: (updates) => updates.withBase,
				updatedWith: (updates) => updates.withoutBase,
				expectedKey: 'REPORT_TARGET_MISMATCH',
				expectedField: 'base',
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="1"]`],
			},
	}

	async function act(params: SclTest.ActParams<DirectUpdateCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const common = { project, target, sourceXml: testCase.sourceXml, targetInstance: BAY1_P1 }
		const withBase = await templateBaseUpdate({ ...common, baseXml: baseP1 })
		const otherUpdate = await templateBaseUpdate({ ...common, baseXml: baseGroups })
		const withOtherBase = Object.assign({}, withBase, { baseQuery: otherUpdate.baseQuery })
		const { baseQuery, ...withoutBase } = withBase
		expect(baseQuery).toBeDefined()
		const updates: Updates = { withBase, withoutBase, withOtherBase }
		const report = await reportOrFail(target.query.lifecycle.report(testCase.reportedFor(updates)))
		const given = testCase.updatedWith(updates)
		let refusal: ReturnType<typeof toDialecteError>
		await target
			.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery: given.sourceQuery,
					iedRef: given.ref,
					anchor: given.anchor,
					fileType: 'ICD',
					targetInstance: given.targetInstance,
					...(given.baseQuery ? { baseQuery: given.baseQuery } : {}),
					report,
				})
			})
			.catch(function refused(error: unknown) {
				refusal = toDialecteError(error)
			})
		expect(refusal?.key).toBe(testCase.expectedKey)
		expect(refusal?.meta?.field).toBe(testCase.expectedField)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
