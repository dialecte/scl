import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Lgos1Beh from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import projectWestDeletedDs1 from './fixtures/project-west-with-bay1-p1-having-deleted-ds1-and-gcb1.xml?raw'
import projectWestDeletedGcb1 from './fixtures/project-west-with-bay1-p1-having-deleted-gcb1.xml?raw'
import projectWestDeletedPtrc1 from './fixtures/project-west-with-bay1-p1-having-deleted-ptrc1.xml?raw'
import projectWestDeletedSettingDai from './fixtures/project-west-with-bay1-p1-xcbr1-setting-dai-deleted-by-the-project.xml?raw'
import {
	decideRequired,
	groupLines,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type NotPermittedCase = SclTest.BaseXmlTestCase & {
	decision: GroupDecision
	/** The groups of the deleted tags the report is expected to hold. */
	expectedGroups: object[]
}

const ADDED_TAGS = ['LN', 'DataSet', 'GSEControl']

// The project deleted a part only the device's tool may delete (the device file's Services leave it fixed): the
// update puts it back as the device has it and says so, the project's edit not permitted.
describe('tx.lifecycle.apply - a part the project deleted that only the device may change, notPermitted apply', () => {
	const testCases: SclTest.TestCases<NotPermittedCase> = {
		'PTRC1 deleted by the project, version 2 leaving it as version 1 → listed added, not waiting, PTRC1 written':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDeletedPtrc1,
				decision: 'accept',
				expectedGroups: [{ change: 'added', tagName: 'LN', requiresDecision: undefined }],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
		'DS1 and gcb1 deleted by the project, a device file fixing them → both listed added, not waiting, both written':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDeletedDs1,
				decision: 'accept',
				expectedGroups: [
					{ change: 'added', tagName: 'DataSet', requiresDecision: undefined },
					{ change: 'added', tagName: 'GSEControl', requiresDecision: undefined },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"]',
					'//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]',
				],
			},
		'gcb1 deleted by the project, a device file with no GSESettings → listed added, not waiting, gcb1 written':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDeletedGcb1,
				decision: 'accept',
				expectedGroups: [{ change: 'added', tagName: 'GSEControl', requiresDecision: undefined }],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]'],
			},
	}

	async function act(params: SclTest.ActParams<NotPermittedCase>): Promise<SclTest.ActResult> {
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
		expect(
			groupLines(report).filter(
				(line) => line.change === 'added' && ADDED_TAGS.includes(line.tagName),
			),
		).toEqual(testCase.expectedGroups)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: {
					decisions: decideRequired({ report, reason: 'no-default', decision: testCase.decision }),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The same deletions with `notPermitted: 'decide'`: the group waits for the user, who accepts it (the device's part is
// put back) or skips it (the project's deletion stays).
describe('tx.lifecycle.apply - a part the project deleted that only the device may change, decided accepted', () => {
	const testCases: SclTest.TestCases<NotPermittedCase> = {
		'PTRC1 deleted by the project, notPermitted decide, the group accepted → waiting not-permitted, PTRC1 written':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDeletedPtrc1,
				decision: 'accept',
				expectedGroups: [{ change: 'added', tagName: 'LN', requiresDecision: 'not-permitted' }],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
	}

	async function act(params: SclTest.ActParams<NotPermittedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		const decide = { ...lifecycle, resolution: { notPermitted: 'decide' as const } }
		const report = await reportOrFail(target.query.lifecycle.report(decide))
		expect(
			groupLines(report).filter(
				(line) => line.change === 'added' && ADDED_TAGS.includes(line.tagName),
			),
		).toEqual(testCase.expectedGroups)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...decide,
				report,
				resolution: {
					notPermitted: 'decide',
					decisions: decideRequired({
						report,
						reason: 'not-permitted',
						decision: testCase.decision,
					}),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.apply - a part the project deleted that only the device may change, decided skipped', () => {
	const testCases: SclTest.TestCases<NotPermittedCase> = {
		'PTRC1 deleted by the project, notPermitted decide, the group skipped → PTRC1 stays deleted': {
			sourceXml: icdVersion2Lgos1Beh,
			targetXml: projectWestDeletedPtrc1,
			decision: 'skip',
			expectedGroups: [{ change: 'added', tagName: 'LN', requiresDecision: 'not-permitted' }],
			unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
		},
	}

	async function act(params: SclTest.ActParams<NotPermittedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		const decide = { ...lifecycle, resolution: { notPermitted: 'decide' as const } }
		const report = await reportOrFail(target.query.lifecycle.report(decide))
		expect(
			groupLines(report).filter(
				(line) => line.change === 'added' && ADDED_TAGS.includes(line.tagName),
			),
		).toEqual(testCase.expectedGroups)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...decide,
				report,
				resolution: {
					notPermitted: 'decide',
					decisions: decideRequired({
						report,
						reason: 'not-permitted',
						decision: testCase.decision,
					}),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A data attribute holding only a value the project may set: deleting it only resets the value to the type's, which the
// project is free to do: the device file leaving it as it was, it stays deleted.
describe('tx.lifecycle.apply - a settable data attribute the project deleted', () => {
	const testCases: SclTest.TestCases<NotPermittedCase> = {
		'the setting data attribute of XCBR1 deleted by the project, version 2 leaving it → not listed, not written':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDeletedSettingDai,
				decision: 'accept',
				expectedGroups: [],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:DAI[@name="setting"]'],
			},
	}

	async function act(params: SclTest.ActParams<NotPermittedCase>): Promise<SclTest.ActResult> {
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
		expect(groupLines(report).filter((line) => line.tagName === 'DAI')).toEqual(
			testCase.expectedGroups,
		)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: {
					decisions: decideRequired({ report, reason: 'no-default', decision: testCase.decision }),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
