import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import baseEnumeration from './fixtures/icd-p1-version-1-setting-an-enumeration.xml?raw'
import baseGroups from './fixtures/icd-p1-version-1-setting-groups.xml?raw'
import icdVersion2Outside from './fixtures/icd-p1-version-2-setting-an-enumeration-outside.xml?raw'
import icdVersion2Group2 from './fixtures/icd-p1-version-2-setting-groups-group-2-changed.xml?raw'
import icdVersion2Setting2 from './fixtures/icd-p1-version-2-xcbr1-setting-2.xml?raw'
import projectWestSetting1 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import projectWestSetting2 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-2-without-lgos2.xml?raw'
import projectWestSetting7 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-7-without-lgos2.xml?raw'
import projectWestEnumerationOn from './fixtures/project-west-with-bay1-p1-xcbr1-setting-an-enumeration-on-without-lgos2.xml?raw'
import projectWestGroups from './fixtures/project-west-with-bay1-p1-xcbr1-setting-groups-without-lgos2.xml?raw'
import { textItems } from './ied-not-permitted-test-steps'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { TextItem } from './ied-not-permitted-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const SETTING_OF_BAY1_P1 = '//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"]'

type ValueCase = SclTest.BaseXmlTestCase & {
	baseXml?: string
	resolution: Resolution
	/** The texts of the report: the ones of the XCBR1 values. */
	expectedTexts: TextItem[]
	expectedSummaryUndecided?: number
	/** Whether the report asks for decisions, and whether the IED is up to date. */
	expectedFlags: { needsDecisions: boolean; upToDate: boolean }
	/** The key the apply is refused with, none: it is made. */
	expectedKey?: string
}

// A value the project may set (`valKind="Set"`), given the version the IED was placed from: what the project left as
// delivered follows the newer version, what only the project changed stays, what both changed differently is asked.
describe('tx.lifecycle.apply - a settable value compared three ways', () => {
	const testCases: SclTest.TestCases<ValueCase> = {
		'setting left at 1 by the project, version 2 setting 2, version 1 as the base → 2 written with the base 1':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				baseXml: baseP1,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: '1', after: '2', base: '1' }],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
			},
		'setting set to 7 by the project, version 2 as version 1 → 7 kept as the project change, the base 1':
			{
				sourceXml: baseP1,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: {},
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedTexts: [
					{ list: 'kept', before: '7', after: '1', base: '1', reason: 'project-change' },
				],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="7"]`],
			},
		'setting set to 7 by the project, version 2 as version 1, the IED taken over → 1 written, taken over, the base 1':
			{
				sourceXml: baseP1,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: { takeOver: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: '7', after: '1', base: '1', takenOver: true }],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="1"]`],
			},
		'setting set to 7 by the project, version 2 setting 2 → conflict kept, undecided, the apply refused DECISION_REQUIRED':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedSummaryUndecided: 1,
				expectedKey: 'DECISION_REQUIRED',
				expectedTexts: [
					{
						list: 'kept',
						before: '7',
						after: '2',
						base: '1',
						reason: 'changed-on-both-sides',
						undecided: true,
					},
				],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="7"]`],
			},
		'setting set to 7 by the project, version 2 setting 2, the IED taken over → 2 written, taken over, the base 1':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: { takeOver: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: '7', after: '2', base: '1', takenOver: true }],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
			},
		'setting set to 7 by the project, version 2 setting 2, take-over all → 2 written, taken over, the base 1':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: { takeOver: 'all' },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: '7', after: '2', base: '1', takenOver: true }],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
			},
		'setting set to 7 by the project, version 2 setting 2, the IED kept → 7 kept, decided: nothing asked':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: { keep: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedTexts: [
					{ list: 'kept', before: '7', after: '2', base: '1', reason: 'changed-on-both-sides' },
				],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="7"]`],
			},
		'setting set to 2 by the project, version 2 setting 2 → nothing, both changed it the same way':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting2,
				baseXml: baseP1,
				resolution: {},
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedTexts: [],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
			},
		'setting held per setting group, left as delivered, version 2 changing group 2 → the group 2 value written alone':
			{
				sourceXml: icdVersion2Group2,
				targetXml: projectWestGroups,
				baseXml: baseGroups,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: '1', after: '2', base: '1' }],
				expectedQueries: [
					`${SETTING_OF_BAY1_P1}[default:Val[@sGroup="2"]="2"][default:Val[@sGroup="1"]="1"]`,
				],
			},
		'enumeration setting left at on by the project, version 2 giving it off outside its new enumeration → off written, no decision':
			{
				sourceXml: icdVersion2Outside,
				targetXml: projectWestEnumerationOn,
				baseXml: baseEnumeration,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: 'on', after: 'off', base: 'on' }],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="off"]`],
			},
		'setting set to 7 by the project, version 2 setting 2, no base given → 7 kept as a settable value':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				resolution: {},
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedTexts: [{ list: 'kept', before: '7', after: '2', reason: 'settable-value' }],
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="7"]`],
			},
	}

	async function act(params: SclTest.ActParams<ValueCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const withResolution = { ...lifecycle, resolution: testCase.resolution }
		const report = await reportOrFail(target.query.lifecycle.report(withResolution))
		expect(textItems(report)).toEqual(testCase.expectedTexts)
		expect(report.summary.undecided).toBe(testCase.expectedSummaryUndecided)
		expect({
			needsDecisions: report.needsDecisions,
			upToDate: report.instances.every((instance) => instance.upToDate),
		}).toEqual(testCase.expectedFlags)
		let key: string | undefined
		await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({
					...withResolution,
					report,
					resolution: { ...testCase.resolution, decisions: atSuggestedAction(report) },
				})
			})
			.catch(function refused(error: unknown) {
				key = toDialecteError(error)?.key
			})
		expect(key).toBe(testCase.expectedKey)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type KeepCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	resolution: Resolution
}

// A keep names a kept item the consumer may keep: a conflict. One naming an element whose item the update writes (taken
// over, or only the newer version's) or keeps without asking (the project's own change) is refused.
describe('query.lifecycle.report - a keep naming an element holding no conflict', () => {
	const testCases: SclTest.TestCases<KeepCase> = {
		'setting set to 7 by the project, version 2 setting 2, the IED kept and taken over → refused KEEP_NOT_OFFERED':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: { keep: [{ element: BAY1_P1 }], takeOver: [{ element: BAY1_P1 }] },
			},
		'setting set to 7 by the project, version 2 as version 1, the IED kept → refused KEEP_NOT_OFFERED':
			{
				sourceXml: baseP1,
				targetXml: projectWestSetting7,
				baseXml: baseP1,
				resolution: { keep: [{ element: BAY1_P1 }] },
			},
	}

	async function act(params: SclTest.ActParams<KeepCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const key = await target.query.lifecycle
			.report({ ...lifecycle, resolution: testCase.resolution })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key,
			)
		expect(key).toBe('KEEP_NOT_OFFERED')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type UpdateIedCase = SclTest.BaseXmlTestCase & {
	resolution: Resolution
	/** The refusal key the update ends in, none: it is made. */
	expectedKey?: string
}

// No report to read decisions from: the update refuses a conflict the consumer has not decided before it writes anything.
describe('tx.lifecycle.update.ied - a settable value both sides changed, given the base and no decisions', () => {
	const testCases: SclTest.TestCases<UpdateIedCase> = {
		'setting set to 7 by the project, version 2 setting 2, no take-over or keep → refused DECISION_REQUIRED, 7 stays':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting7,
				resolution: {},
				expectedKey: 'DECISION_REQUIRED',
				expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="7"]`],
			},
		'setting set to 7 by the project, version 2 setting 2, the IED kept → made, 7 kept': {
			sourceXml: icdVersion2Setting2,
			targetXml: projectWestSetting7,
			resolution: { keep: [{ element: BAY1_P1 }] },
			expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="7"]`],
		},
		'setting set to 7 by the project, version 2 setting 2, the IED taken over → made, 2 written': {
			sourceXml: icdVersion2Setting2,
			targetXml: projectWestSetting7,
			resolution: { takeOver: [{ element: BAY1_P1 }] },
			expectedQueries: [`${SETTING_OF_BAY1_P1}[default:Val="2"]`],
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
