import baseGgio1Device from './fixtures/icd-p1-version-1-ggio1-reading-the-breaker-device.xml?raw'
import baseGgio1Raw from './fixtures/icd-p1-version-1-ggio1-reading-the-breaker-raw.xml?raw'
import baseGgio1 from './fixtures/icd-p1-version-1-ggio1-reading-the-breaker.xml?raw'
import baseDefaultInstanceWithAddress from './fixtures/icd-p1-version-1-setting-default-1-instance-with-an-internal-address.xml?raw'
import baseDefault from './fixtures/icd-p1-version-1-setting-default-1-kept.xml?raw'
import baseDefaultReadOnly from './fixtures/icd-p1-version-1-setting-default-1-read-only.xml?raw'
import baseDefaultWithoutGroup from './fixtures/icd-p1-version-1-setting-default-1-without-a-group.xml?raw'
import baseDefaultWithoutDataObject from './fixtures/icd-p1-version-1-setting-default-1-without-its-data-object.xml?raw'
import baseDefaultNoInstance from './fixtures/icd-p1-version-1-setting-default-1-without-its-instance.xml?raw'
import icdGgio1ByItsState from './fixtures/icd-p1-version-2-ggio1-reading-the-breaker-by-its-state.xml?raw'
import icdGgio1Device from './fixtures/icd-p1-version-2-ggio1-reading-the-breaker-device-setting-2.xml?raw'
import icdGgio1RawByState from './fixtures/icd-p1-version-2-ggio1-reading-the-breaker-raw-by-its-state.xml?raw'
import icdGgio1Raw from './fixtures/icd-p1-version-2-ggio1-reading-the-breaker-raw-setting-2.xml?raw'
import icdGgio1Setting2 from './fixtures/icd-p1-version-2-ggio1-reading-the-breaker-setting-2.xml?raw'
import icdDefault5 from './fixtures/icd-p1-version-2-setting-default-1-instance-5.xml?raw'
import icdDefaultDropped from './fixtures/icd-p1-version-2-setting-default-1-instance-dropped.xml?raw'
import icdDefault from './fixtures/icd-p1-version-2-setting-default-1-kept.xml?raw'
import icdDefaultReadOnly from './fixtures/icd-p1-version-2-setting-default-1-read-only.xml?raw'
import icdDefaultWithoutGroup5 from './fixtures/icd-p1-version-2-setting-default-1-without-a-group-instance-5.xml?raw'
import icdDefaultWithoutGroup from './fixtures/icd-p1-version-2-setting-default-1-without-a-group.xml?raw'
import icdWithoutGgio1 from './fixtures/icd-p1-version-2-without-ggio1.xml?raw'
import projectGgio1Raw from './fixtures/project-west-with-bay1-p1-ggio1-reading-its-breaker-as-delivered-raw.xml?raw'
import projectGgio1Device from './fixtures/project-west-with-bay1-p1-ggio1-reading-its-breaker-read-only-as-delivered.xml?raw'
import projectGgio1 from './fixtures/project-west-with-bay1-p1-ggio1-reading-its-breaker-without-lgos2.xml?raw'
import projectAt1 from './fixtures/project-west-with-bay1-p1-setting-default-1-at-1-without-lgos2.xml?raw'
import projectAt3 from './fixtures/project-west-with-bay1-p1-setting-default-1-at-3-without-lgos2.xml?raw'
import projectAt4 from './fixtures/project-west-with-bay1-p1-setting-default-1-at-4-without-lgos2.xml?raw'
import projectLeftToDefault from './fixtures/project-west-with-bay1-p1-setting-default-1-left-to-it-without-lgos2.xml?raw'
import projectReadOnlyLeftToDefault from './fixtures/project-west-with-bay1-p1-setting-default-1-read-only-left-to-it-without-lgos2.xml?raw'
import projectGroupsAt1 from './fixtures/project-west-with-bay1-p1-setting-groups-at-1-without-lgos2.xml?raw'
import { textItems } from './ied-not-permitted-test-steps'
import {
	atSuggestedAction,
	groupLines,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { TextItem } from './ied-not-permitted-test-steps.types'
import type { GroupLine } from './ied-template-base-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const SETTING = '//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"]'
const SET_SRC_REF = '//default:IED[@name="BAY1_P1"]//default:DAI[@name="setSrcRef"]'

type SemanticCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	/** The texts of the report: the ones of the XCBR1 and GGIO1 values. */
	expectedTexts: TextItem[]
	/** What each group of the report is. */
	expectedGroups: GroupLine[]
	expectedUndecided?: number
	expectedFlags: { needsDecisions: boolean; upToDate: boolean }
	/** The key the apply is refused with, none: it is made. */
	expectedKey?: string
	notPermitted?: 'decide'
}

// A value judged by what it means, given the version the IED was placed from: a value left to the type default, a
// holder the project left to it or set, the groups a value without group stands for, a reference in the project's names.
describe('tx.lifecycle.apply - a value compared by what it means', () => {
	const testCases: SclTest.TestCases<SemanticCase> = {
		'setting left to its default by the project, version 2 as version 1 → nothing listed, no instance (pin)':
			{
				sourceXml: icdDefault,
				targetXml: projectLeftToDefault,
				baseXml: baseDefault,
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedGroups: [],
				expectedTexts: [],
				unexpectedQueries: [SETTING],
			},
		'setting left to its default by the project, version 2 giving it 5 → the instance added, no decision':
			{
				sourceXml: icdDefault5,
				targetXml: projectLeftToDefault,
				baseXml: baseDefault,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'added', tagName: 'DAI', requiresDecision: undefined }],
				expectedTexts: [],
				expectedQueries: [`${SETTING}[default:Val="5"]`],
			},
		'setting set to 4 by the project, version 2 giving it 5, the base without the instance → one conflict, no second instance':
			{
				sourceXml: icdDefault5,
				targetXml: projectAt4,
				baseXml: baseDefaultNoInstance,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [],
				expectedUndecided: 1,
				expectedKey: 'DECISION_REQUIRED',
				expectedTexts: [
					{
						list: 'kept',
						before: '4',
						after: '5',
						base: '1',
						reason: 'changed-on-both-sides',
						undecided: true,
					},
				],
				expectedQueries: [`${SETTING}[default:Val="4"]`],
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DAI[@name!="setting"][starts-with(@name,"setting")]',
				],
			},
		'setting set to 3 by the project, version 2 dropping the instance to its default 1 → 3 kept as the project change, the instance stays':
			{
				sourceXml: icdDefaultDropped,
				targetXml: projectAt3,
				baseXml: baseDefault,
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedGroups: [],
				expectedTexts: [
					{ list: 'kept', before: '3', after: '1', base: '1', reason: 'project-change' },
				],
				expectedQueries: [`${SETTING}[default:Val="3"]`],
			},
		'setting left at 1 by the project, version 2 dropping the instance to its default 1 → nothing listed, the instance stays':
			{
				sourceXml: icdDefaultDropped,
				targetXml: projectAt1,
				baseXml: baseDefault,
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedGroups: [],
				expectedTexts: [],
				expectedQueries: [`${SETTING}[default:Val="1"]`],
			},
		'setting deleted by the project, the base instance holding an internal address, version 2 giving it 5 → asked (pin)':
			{
				sourceXml: icdDefault5,
				targetXml: projectLeftToDefault,
				baseXml: baseDefaultInstanceWithAddress,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [
					{ change: 'added', tagName: 'DAI', requiresDecision: 'deleted-but-changed' },
				],
				expectedTexts: [],
				unexpectedQueries: [SETTING],
			},
		'setting of a group, held per group at 1 by the project, version 2 as version 1 → nothing listed, both groups stay':
			{
				sourceXml: icdDefaultWithoutGroup,
				targetXml: projectGroupsAt1,
				baseXml: baseDefaultWithoutGroup,
				expectedFlags: { needsDecisions: false, upToDate: true },
				expectedGroups: [],
				expectedTexts: [],
				expectedQueries: [`${SETTING}[default:Val[@sGroup="1"]="1"][default:Val[@sGroup="2"]="1"]`],
				unexpectedQueries: [`${SETTING}[default:Val[not(@sGroup)]]`],
			},
		'setting of a group, held per group at 1 by the project, version 2 giving the value without group 5 → 5 written in both groups':
			{
				sourceXml: icdDefaultWithoutGroup5,
				targetXml: projectGroupsAt1,
				baseXml: baseDefaultWithoutGroup,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [
					{ change: 'modified', tagName: 'Val', requiresDecision: undefined },
					{ change: 'modified', tagName: 'Val', requiresDecision: undefined },
				],
				expectedTexts: [
					{ list: 'written', before: '1', after: '5', base: '1' },
					{ list: 'written', before: '1', after: '5', base: '1' },
				],
				expectedQueries: [`${SETTING}[default:Val[@sGroup="1"]="5"][default:Val[@sGroup="2"]="5"]`],
				unexpectedQueries: [`${SETTING}[default:Val[not(@sGroup)]]`],
			},
		'read-only setting deleted by the project, notPermitted decide → the deletion listed not-permitted (pin)':
			{
				sourceXml: icdDefaultReadOnly,
				targetXml: projectReadOnlyLeftToDefault,
				baseXml: baseDefaultReadOnly,
				notPermitted: 'decide',
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [
					{
						change: 'added',
						tagName: 'DAI',
						requiresDecision: 'not-permitted',
						notPermitted: true,
					},
				],
				expectedTexts: [],
				unexpectedQueries: [SETTING],
			},
		'reference read by the device file, the project having renamed its IED, version 2 changing the setting only → the reference not listed, kept in the project names':
			{
				sourceXml: icdGgio1Setting2,
				targetXml: projectGgio1,
				baseXml: baseGgio1,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'modified', tagName: 'Val', requiresDecision: undefined }],
				expectedTexts: [{ list: 'written', before: '1', after: '2', base: '1' }],
				expectedQueries: [`${SET_SRC_REF}[default:Val="BAY1_P1LD0/Q0XCBR1.Pos.q"]`],
			},
		'reference read by the device file, the project having renamed its IED, version 2 reading the state → written in the project names':
			{
				sourceXml: icdGgio1ByItsState,
				targetXml: projectGgio1,
				baseXml: baseGgio1,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'modified', tagName: 'Val', requiresDecision: undefined }],
				expectedTexts: [
					{
						list: 'written',
						before: 'BAY1_P1LD0/Q0XCBR1.Pos.q',
						after: 'BAY1_P1LD0/Q0XCBR1.Pos.stVal',
						base: 'BAY1_P1LD0/Q0XCBR1.Pos.q',
					},
				],
				expectedQueries: [`${SET_SRC_REF}[default:Val="BAY1_P1LD0/Q0XCBR1.Pos.stVal"]`],
			},
		'setting set to 4 by the project, version 2 giving the data object with it 5, the base without the data object → one conflict, no second data object':
			{
				sourceXml: icdDefault5,
				targetXml: projectAt4,
				baseXml: baseDefaultWithoutDataObject,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [],
				expectedUndecided: 1,
				expectedKey: 'DECISION_REQUIRED',
				expectedTexts: [
					{
						list: 'kept',
						before: '4',
						after: '5',
						base: '1',
						reason: 'changed-on-both-sides',
						undecided: true,
					},
				],
				expectedQueries: [`${SETTING}[default:Val="4"]`],
				unexpectedQueries: ['(//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"])[2]'],
			},
		'reference read by the device file, the project having renamed its IED, version 2 without the logical node → removed, no decision':
			{
				sourceXml: icdWithoutGgio1,
				targetXml: projectGgio1,
				baseXml: baseGgio1,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'removed', tagName: 'LN', requiresDecision: undefined }],
				expectedTexts: [],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="GGIO"]'],
			},
		'reference not imported, left raw by the project, version 2 reading the state → written as the device file has it':
			{
				sourceXml: icdGgio1RawByState,
				targetXml: projectGgio1Raw,
				baseXml: baseGgio1Raw,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'modified', tagName: 'Val', requiresDecision: undefined }],
				expectedTexts: [
					{
						list: 'written',
						before: 'TEMPLATELD0/Q0XCBR1.Pos.q',
						after: 'TEMPLATELD0/Q0XCBR1.Pos.stVal',
						base: 'TEMPLATELD0/Q0XCBR1.Pos.q',
					},
				],
				expectedQueries: [`${SET_SRC_REF}[default:Val="TEMPLATELD0/Q0XCBR1.Pos.stVal"]`],
			},
		'reference not imported, left raw by the project, version 2 changing the setting only → the reference not listed (pin)':
			{
				sourceXml: icdGgio1Raw,
				targetXml: projectGgio1Raw,
				baseXml: baseGgio1Raw,
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'modified', tagName: 'Val', requiresDecision: undefined }],
				expectedTexts: [{ list: 'written', before: '1', after: '2', base: '1' }],
				expectedQueries: [`${SET_SRC_REF}[default:Val="TEMPLATELD0/Q0XCBR1.Pos.q"]`],
			},
		'read-only reference as delivered on the renamed IED, notPermitted decide → no not-permitted item (pin)':
			{
				sourceXml: icdGgio1Device,
				targetXml: projectGgio1Device,
				baseXml: baseGgio1Device,
				notPermitted: 'decide',
				expectedFlags: { needsDecisions: true, upToDate: false },
				expectedGroups: [{ change: 'modified', tagName: 'Val', requiresDecision: undefined }],
				expectedTexts: [{ list: 'written', before: '1', after: '2', base: '1' }],
				expectedQueries: [`${SET_SRC_REF}[default:Val="TEMPLATELD0/Q0XCBR1.Pos.q"]`],
			},
	}

	async function act(params: SclTest.ActParams<SemanticCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const withResolution = { ...lifecycle, resolution: { notPermitted: testCase.notPermitted } }
		const report = await reportOrFail(target.query.lifecycle.report(withResolution))
		expect(textItems(report)).toEqual(testCase.expectedTexts)
		expect(groupLines(report)).toEqual(testCase.expectedGroups)
		expect(report.summary.undecided).toBe(testCase.expectedUndecided)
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
					resolution: { ...withResolution.resolution, decisions: atSuggestedAction(report) },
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
