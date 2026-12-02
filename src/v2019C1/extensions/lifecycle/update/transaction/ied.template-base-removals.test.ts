import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2KeepingUuids from './fixtures/icd-p1-version-2-keeping-the-uuids-of-version-1.xml?raw'
import projectWestPtrc1Bound from './fixtures/project-west-with-bay1-p1-ptrc1-bound-to-an-lnode.xml?raw'
import projectWestPtrc1Valued from './fixtures/project-west-with-bay1-p1-ptrc1-holding-a-value.xml?raw'
import {
	decideRequired,
	atSuggestedAction,
	groupLines,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type RemovalCase = SclTest.BaseXmlTestCase & {
	/** What the removed-but-changed group is told: absent, it is left out of the decisions. */
	decision?: GroupDecision
	/** The line of the PTRC1 group the report is expected to hold. */
	expectedGroup: object
}

// Version 2 drops PTRC1; BAY1_P1's PTRC1 is bound by an LNode and unchanged since the placement.
describe('tx.lifecycle.apply - an element a new version drops that the project left unchanged', () => {
	const testCases: SclTest.TestCases = {
		'version 2 dropping PTRC1, an LNode bound to it, version 1 as its base → PTRC1 removed, the LNode released':
			{
				// the project's PTRC1 (b1000000-...-0008) holds nothing the project set; an LNode of bay BAY1 names it
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1Bound,
				expectedQueries: [
					'/default:SCL/default:Substation/default:VoltageLevel/default:Bay[@name="BAY1"]/default:LNode[@lnClass="PTRC"][@iedName="None"][not(@lnUuid)]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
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

// BAY1_P1's PTRC1 holds a value the project set: what version 2 drops, the project changed. No default: the group waits.
describe('tx.lifecycle.apply - an element a new version drops that the project changed inside', () => {
	const testCases: SclTest.TestCases<RemovalCase> = {
		'version 2 dropping PTRC1 holding a value, the group accepted → listed removed-but-changed, PTRC1 removed':
			{
				// the project's PTRC1 holds Beh stVal 1
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1Valued,
				decision: 'accept',
				expectedGroup: {
					change: 'removed',
					tagName: 'LN',
					requiresDecision: 'removed-but-changed',
				},
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
		'version 2 dropping PTRC1 holding a value, the group skipped → PTRC1 kept with its value': {
			sourceXml: icdVersion2,
			targetXml: projectWestPtrc1Valued,
			decision: 'skip',
			expectedGroup: { change: 'removed', tagName: 'LN', requiresDecision: 'removed-but-changed' },
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]/default:DOI[@name="Beh"]/default:DAI[@name="stVal"][default:Val="1"]',
			],
		},
	}

	async function act(params: SclTest.ActParams<RemovalCase>): Promise<SclTest.ActResult> {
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
		expect(groupLines(report).filter((line) => line.requiresDecision !== undefined)).toEqual([
			testCase.expectedGroup,
		])
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: {
					decisions: decideRequired({
						report,
						reason: 'removed-but-changed',
						decision: testCase.decision,
					}),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The decision is the user's: left out of the decisions, the apply writes nothing, the recipe too.
describe('tx.lifecycle.apply - a removed-but-changed element left out of the decisions', () => {
	const testCases: SclTest.TestCases = {
		'version 2 dropping PTRC1 holding a value, its group left out → refused DECISION_REQUIRED, nothing staged':
			{
				// the project's PTRC1 holds Beh stVal 1
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1Valued,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]/default:DOI[@name="Beh"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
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
		let outcome: object = {}
		let staged: readonly unknown[] = []
		await target.transaction(async function applyWithoutTheDecision(tx) {
			outcome = await tx.lifecycle
				.apply({
					...lifecycle,
					report,
					resolution: {
						decisions: decideRequired({
							report,
							reason: 'removed-but-changed',
							decision: undefined,
						}),
					},
				})
				.then(
					() => ({}),
					function keyOf(error: unknown) {
						return { key: toDialecteError(error)?.key }
					},
				)
			staged = tx.getStagedOperations()
		})
		expect(outcome).toEqual({ key: 'DECISION_REQUIRED' })
		expect(staged).toEqual([])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.update.ied - a removed-but-changed element and no decisions', () => {
	const testCases: SclTest.TestCases = {
		'version 2 dropping PTRC1 holding a value, no report → refused DECISION_REQUIRED, nothing staged':
			{
				// the recipe never takes the new version for the user where the project changed what it drops
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1Valued,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]/default:DOI[@name="Beh"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance, baseQuery } = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		let outcome: object = {}
		let staged: readonly unknown[] = []
		await target.transaction(async function updateTheIed(tx) {
			outcome = await tx.lifecycle.update
				.ied({ sourceQuery, iedRef: ref, anchor, fileType: 'ICD', targetInstance, baseQuery })
				.then(
					() => ({}),
					function keyOf(error: unknown) {
						return { key: toDialecteError(error)?.key }
					},
				)
			staged = tx.getStagedOperations()
		})
		expect(outcome).toEqual({ key: 'DECISION_REQUIRED' })
		expect(staged).toEqual([])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The device file keeps its uuids: the IED is found by lineage and the base pairs with it by uuid.
describe('query.lifecycle.report - a device file keeping its uuids, given its base', () => {
	const testCases: SclTest.TestCases = {
		'version 2 keeping the uuids of version 1, dropping PTRC1 held with a value, version 1 as its base → found by lineage, PTRC1 listed removed-but-changed':
			{
				// version 2 carries version 1's uuids on what it keeps (the lineage BAY1_P1 names), fresh ones on what it gains
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestPtrc1Valued,
			},
	}

	async function act(params: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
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
		expect(report.instances.map((instance) => instance.correlation)).toEqual(['lineage'])
		expect(groupLines(report).filter((line) => line.requiresDecision !== undefined)).toEqual([
			{ change: 'removed', tagName: 'LN', requiresDecision: 'removed-but-changed' },
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
