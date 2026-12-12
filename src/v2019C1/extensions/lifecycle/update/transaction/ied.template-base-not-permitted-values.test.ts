import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Lgos1Beh from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import projectWestFixedAndSettingSet from './fixtures/project-west-with-bay1-p1-xcbr1-fixed-and-setting-values-set-by-the-project.xml?raw'
import projectWestFixedSetAlone from './fixtures/project-west-with-bay1-p1-xcbr1-fixed-value-set-by-the-project-without-lgos2.xml?raw'
import projectWestFixedSet from './fixtures/project-west-with-bay1-p1-xcbr1-fixed-value-set-by-the-project.xml?raw'
import projectWestSettingSet from './fixtures/project-west-with-bay1-p1-xcbr1-setting-value-set-by-the-project.xml?raw'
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

// The project set a value only the device's tool may set: version 2 leaves it as version 1 had it, so the update writes
// the device file's and says so (apply), or keeps the project's and waits for the consumer (decide).
describe('tx.lifecycle.apply - a value the project set that only the device may set', () => {
	const testCases: SclTest.TestCases<ValueCase> = {
		'fixed set to 7 by the project, version 2 leaving 1, version 1 as the base → 1 written, said not permitted, the base 1':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedSet,
				baseXml: baseP1,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [
					{ list: 'written', before: '7', after: '1', base: '1', notPermitted: true },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="1"]',
				],
			},
		'fixed set to 7 by the project, notPermitted decide → 7 kept, waiting, the apply refused DECISION_REQUIRED':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedSet,
				baseXml: baseP1,
				resolution: { notPermitted: 'decide' },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [
					{
						list: 'kept',
						before: '7',
						after: '1',
						base: '1',
						reason: 'not-permitted',
						undecided: true,
					},
				],
				expectedSummaryUndecided: 1,
				expectedKey: 'DECISION_REQUIRED',
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="7"]',
				],
			},
		'fixed set to 7 by the project, notPermitted decide, the IED kept → 7 kept, decided, written nowhere':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedSet,
				baseXml: baseP1,
				resolution: { notPermitted: 'decide', keep: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [
					{ list: 'kept', before: '7', after: '1', base: '1', reason: 'not-permitted' },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="7"]',
				],
			},
		'fixed set to 7 by the project, notPermitted decide, the IED taken over → 1 written, taken over':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedSet,
				baseXml: baseP1,
				resolution: { notPermitted: 'decide', takeOver: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [
					{
						list: 'written',
						before: '7',
						after: '1',
						base: '1',
						notPermitted: true,
						takenOver: true,
					},
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="1"]',
				],
			},
		'fixed and setting set to 7 by the project, notPermitted decide, the IED taken over → both written 1, the setting taken over too, the fixed said not permitted':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedAndSettingSet,
				baseXml: baseP1,
				resolution: { notPermitted: 'decide', takeOver: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [
					{ list: 'written', before: '7', after: '1', base: '1', takenOver: true },
					{
						list: 'written',
						before: '7',
						after: '1',
						base: '1',
						notPermitted: true,
						takenOver: true,
					},
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="1"]',
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"][default:Val="1"]',
				],
			},
		// version 2 is version 1 itself: the project's edit is the only difference, so the flags tell the edit alone
		'fixed set to 7 by the project, version 2 as version 1, notPermitted decide → 7 kept, waiting: decisions asked, not up to date':
			{
				sourceXml: baseP1,
				targetXml: projectWestFixedSetAlone,
				baseXml: baseP1,
				resolution: { notPermitted: 'decide' },
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedSummaryUndecided: 1,
				expectedKey: 'DECISION_REQUIRED',
				expectedTexts: [
					{
						list: 'kept',
						before: '7',
						after: '1',
						base: '1',
						reason: 'not-permitted',
						undecided: true,
					},
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="7"]',
				],
			},
		'fixed set to 7 by the project, version 2 as version 1, notPermitted decide, the IED kept → 7 kept, decided: nothing asked, up to date':
			{
				sourceXml: baseP1,
				targetXml: projectWestFixedSetAlone,
				baseXml: baseP1,
				resolution: { notPermitted: 'decide', keep: [{ element: BAY1_P1 }] },
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedTexts: [
					{ list: 'kept', before: '7', after: '1', base: '1', reason: 'not-permitted' },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="7"]',
				],
			},
		'fixed set to 7 by the project, no base given → 1 written as any change, not said not permitted':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestFixedSet,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [{ list: 'written', before: '7', after: '1' }],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="fixed"][default:Val="1"]',
				],
			},
		'setting set to 7 by the project, a value the project may set → 7 kept, the project change, nothing not permitted':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestSettingSet,
				baseXml: baseP1,
				resolution: {},
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedTexts: [
					{ list: 'kept', before: '7', after: '1', base: '1', reason: 'project-change' },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"][default:Val="7"]',
				],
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
	keep: Resolution['keep']
	notPermitted?: Resolution['notPermitted']
}

// A keep names an edit the report lists as not permitted: one naming no such edit is refused.
describe('query.lifecycle.report - a keep naming an element holding no not-permitted edit', () => {
	const testCases: SclTest.TestCases<KeepCase> = {
		'fixed set to 7 by the project, notPermitted apply, the IED kept → refused KEEP_NOT_OFFERED': {
			sourceXml: icdVersion2Lgos1Beh,
			targetXml: projectWestFixedSet,
			baseXml: baseP1,
			keep: [{ element: BAY1_P1 }],
		},
		'setting set to 7 by the project, notPermitted decide, the IED kept → refused KEEP_NOT_OFFERED':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestSettingSet,
				baseXml: baseP1,
				notPermitted: 'decide',
				keep: [{ element: BAY1_P1 }],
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
			.report({
				...lifecycle,
				resolution: { keep: testCase.keep, notPermitted: testCase.notPermitted },
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key,
			)
		expect(key).toBe('KEEP_NOT_OFFERED')
	}

	runSclTestCases.withoutExport({ testCases, act })
})
