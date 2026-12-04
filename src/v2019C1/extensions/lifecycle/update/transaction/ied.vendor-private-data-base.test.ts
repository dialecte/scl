import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names-holding-acme-private-data.xml?raw'
import icdVersion2KeepingTheData from './fixtures/icd-p1-version-2-keeping-the-uuids-and-the-acme-private-data.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-keeping-the-uuids-dropping-the-acme-note-and-revising-the-acme-config.xml?raw'
import icdVersion2DroppingTheXcbr from './fixtures/icd-p1-version-2-keeping-the-uuids-dropping-the-xcbr-logical-node.xml?raw'
import projectDeletedConfig from './fixtures/project-west-with-bay1-p1-having-deleted-its-acme-config.xml?raw'
import projectEditedConfig from './fixtures/project-west-with-bay1-p1-having-edited-its-acme-config.xml?raw'
import projectEditedNote from './fixtures/project-west-with-bay1-p1-having-edited-its-acme-note.xml?raw'
import projectWest from './fixtures/project-west-with-bay1-p1-holding-acme-private-data.xml?raw'
import {
	atSuggestedAction,
	decideRequired,
	groupLines,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DecisionRequiredReason,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

const PARAM = '*[local-name()="Config"]/*[local-name()="Param"]'
const IED_NOTE = '/default:SCL/default:IED[@name="BAY1_P1"]/default:Private[@type="ACME-NOTE"]'
const CONFIG =
	'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"]/default:Private[@type="ACME-CONFIG"]'

type WaitingCase = SclTest.BaseXmlTestCase & {
	/** What the group waiting for a decision is told: absent, it is left out of the decisions. */
	decision?: GroupDecision
	reason: DecisionRequiredReason
	/** The groups of Private the report holds that wait for a decision, `<change> Private`. */
	expectedWaiting: string[]
}

describe('tx.lifecycle.apply - private data a new version drops, given the version the IED was placed from', () => {
	const testCases: SclTest.TestCases = {
		'version 2 dropping the IED note the project left as version 1 had it, each group at its suggested action → the note removed, the changed configuration replaced':
			{
				// BAY1_P1 holds the note and the configuration exactly as version 1; version 2 drops the note, revises the configuration
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: [`${CONFIG}[count(${PARAM})=1]/${PARAM}[@name="t"][@value="20"]`],
				unexpectedQueries: [IED_NOTE],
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

describe('tx.lifecycle.apply - private data the project changed or deleted, a new version changing it too', () => {
	const testCases: SclTest.TestCases<WaitingCase> = {
		'version 2 dropping the IED note the project edited, the group accepted → listed removed-but-changed, the note removed':
			{
				// the project's IED note reads "edited", version 1's "v1 note"
				sourceXml: icdVersion2,
				targetXml: projectEditedNote,
				reason: 'removed-but-changed',
				decision: 'accept',
				expectedWaiting: ['removed Private'],
				unexpectedQueries: [IED_NOTE],
			},
		'version 2 dropping the IED note the project edited, the group skipped → the project’s note kept':
			{
				sourceXml: icdVersion2,
				targetXml: projectEditedNote,
				reason: 'removed-but-changed',
				decision: 'skip',
				expectedWaiting: ['removed Private'],
				expectedQueries: [`${IED_NOTE}[.="edited"]`],
			},
		'version 2 revising the configuration the project deleted, the group accepted → listed deleted-but-changed, the configuration added':
			{
				// the project has no ACME-CONFIG on Q0XCBR1; version 2 changes it (t 20)
				sourceXml: icdVersion2,
				targetXml: projectDeletedConfig,
				reason: 'deleted-but-changed',
				decision: 'accept',
				expectedWaiting: ['added Private'],
				expectedQueries: [`${CONFIG}[count(${PARAM})=1]/${PARAM}[@name="t"][@value="20"]`],
			},
		'version 2 revising the configuration the project deleted, the group skipped → still deleted': {
			sourceXml: icdVersion2,
			targetXml: projectDeletedConfig,
			reason: 'deleted-but-changed',
			decision: 'skip',
			expectedWaiting: ['added Private'],
			unexpectedQueries: [CONFIG],
		},
		'version 2 keeping the configuration as version 1 had it, the project having deleted it → not listed, still deleted':
			{
				// version 2 changes configVersion only
				sourceXml: icdVersion2KeepingTheData,
				targetXml: projectDeletedConfig,
				reason: 'deleted-but-changed',
				expectedWaiting: [],
				unexpectedQueries: [CONFIG],
			},
	}

	async function act(params: SclTest.ActParams<WaitingCase>): Promise<SclTest.ActResult> {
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
		const waiting = groupLines(report)
			.filter((line) => line.tagName === 'Private' && line.requiresDecision === testCase.reason)
			.map((line) => `${line.change} ${line.tagName}`)
		expect(waiting).toEqual(testCase.expectedWaiting)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: {
					decisions: decideRequired({
						report,
						reason: testCase.reason,
						decision: testCase.decision,
					}),
				},
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.apply - a logical node a new version drops, its private data changed by the project', () => {
	const testCases: SclTest.TestCases = {
		'version 2 dropping Q0XCBR1 whose configuration the project edited, each group at its suggested action → the node removed with no decision asked':
			{
				// the node is the base's as far as the dialecte compares it: what its wrapper holds is the vendor's, not walked
				sourceXml: icdVersion2DroppingTheXcbr,
				targetXml: projectEditedConfig,
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"]'],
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
		const nodesRemoved = groupLines(report).filter(
			(line) => line.tagName === 'LN' && line.change === 'removed',
		)
		expect(nodesRemoved.map((line) => line.requiresDecision)).toEqual([undefined])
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
