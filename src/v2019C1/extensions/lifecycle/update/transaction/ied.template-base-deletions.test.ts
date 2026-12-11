import baseP1AllConf from './fixtures/icd-p1-version-1-gse-settings-all-conf.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Addressed from './fixtures/icd-p1-version-2-addressed-10-0-0-9.xml?raw'
import icdVersion2Ds1Fcda from './fixtures/icd-p1-version-2-ds1-gaining-an-fcda-gse-settings-all-conf.xml?raw'
import icdVersion2Lgos1BehAllConf from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-gse-settings-all-conf.xml?raw'
import projectWestDeletedDs1 from './fixtures/project-west-with-bay1-p1-having-deleted-ds1-and-gcb1-gse-settings-all-conf.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import {
	decideRequired,
	atSuggestedAction,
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

type DeletionCase = SclTest.BaseXmlTestCase & {
	decision?: GroupDecision
	/** The tags of the groups the report is expected to hold, by change. */
	expectedGroups: object[]
}

// The project deleted BAY1_P1's DS1 and gcb1; version 2 leaves them as in version 1: they stay deleted, said nowhere.
describe('tx.lifecycle.apply - an element the project deleted that a new version left unchanged', () => {
	const testCases: SclTest.TestCases<DeletionCase> = {
		'DS1 and gcb1 deleted by the project, version 2 leaving them unchanged, version 1 as its base → neither listed nor written':
			{
				// version 2 only gives LGOS1 a Beh value
				sourceXml: icdVersion2Lgos1BehAllConf,
				targetXml: projectWestDeletedDs1,
				expectedGroups: [],
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet',
					'//default:IED[@name="BAY1_P1"]//default:GSEControl',
				],
			},
	}

	async function act(params: SclTest.ActParams<DeletionCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1AllConf,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(
			groupLines(report).filter((line) => ['DataSet', 'GSEControl'].includes(line.tagName)),
		).toEqual(testCase.expectedGroups)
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

// Version 2 gives DS1 an FCDA the project deleted DS1 with: the vendor changed what the project deleted. No default.
describe('tx.lifecycle.apply - an element the project deleted that a new version changed', () => {
	const testCases: SclTest.TestCases<DeletionCase> = {
		'DS1 deleted by the project, version 2 gaining an FCDA in DS1, the group accepted → listed deleted-but-changed, DS1 added with both FCDAs, gcb1 still absent':
			{
				// version 2 lists Q0XCBR1's Pos and LGOS1's Beh in DS1
				sourceXml: icdVersion2Ds1Fcda,
				targetXml: projectWestDeletedDs1,
				decision: 'accept',
				expectedGroups: [
					{ change: 'added', tagName: 'DataSet', requiresDecision: 'deleted-but-changed' },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"][count(default:FCDA)=2]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:GSEControl'],
			},
		'DS1 deleted by the project, version 2 gaining an FCDA in DS1, the group skipped → DS1 stays deleted':
			{
				// version 2 lists two FCDAs in DS1, the project holds no DS1
				sourceXml: icdVersion2Ds1Fcda,
				targetXml: projectWestDeletedDs1,
				decision: 'skip',
				expectedGroups: [
					{ change: 'added', tagName: 'DataSet', requiresDecision: 'deleted-but-changed' },
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:DataSet'],
			},
	}

	async function act(params: SclTest.ActParams<DeletionCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1AllConf,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(
			groupLines(report).filter((line) => ['DataSet', 'GSEControl'].includes(line.tagName)),
		).toEqual(testCase.expectedGroups)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: {
					decisions: decideRequired({
						report,
						reason: 'deleted-but-changed',
						decision: testCase.decision,
					}),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Addresses are the system tool's: version 2 changes the device's default, the project's address stays, said nowhere.
describe('tx.lifecycle.apply - an address the project set, a new version changing the device s default', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1 addressed 10.0.1.1 by the project, version 2 addressing the device 10.0.0.9, version 1 as its base → 10.0.1.1 kept, no connection change listed':
			{
				// the device's default was 10.0.0.1 in version 1
				sourceXml: icdVersion2Addressed,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP[@iedName="BAY1_P1"])=1]/default:ConnectedAP[@iedName="BAY1_P1"]/default:Address/default:P[@type="IP"][.="10.0.1.1"]',
				],
				unexpectedQueries: ['//default:P[.="10.0.0.9"]'],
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
		expect(
			groupLines(report).filter((line) =>
				['SubNetwork', 'ConnectedAP', 'Address', 'P'].includes(line.tagName),
			),
		).toEqual([])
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
