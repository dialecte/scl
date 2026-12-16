import { everyGroup, iidUpdateOfP1 } from './__tests__/iid-connection-update-test-steps'
import { updateP1Directly } from './__tests__/iid-direct-update-test-steps'
import {
	asSuggested,
	entriesOf,
	minRequestedNodesOf,
} from './__tests__/project-file-entry-test-steps'
import icdGainingAGseRequiringWestAtVersion0 from './fixtures/icd-p1-version-2-gaining-a-gse-for-gcb1-requiring-west-at-version-0.xml?raw'
import iidFromRevisionABindingAnInputToX from './fixtures/iid-update/iid-p1-from-revision-a-binding-an-input-to-x.xml?raw'
import iidFromRevisionA from './fixtures/iid-update/iid-p1-from-revision-a.xml?raw'
import iidNamingNoProjectFile from './fixtures/iid-update/iid-p1-naming-no-project-file.xml?raw'
import projectNorthAtRevisionC from './fixtures/iid-update/project-north-at-revision-c-with-p1-requiring-revision-b.xml?raw'
import projectNorthRequiringNoFile from './fixtures/iid-update/project-north-with-p1-requiring-no-file.xml?raw'
import projectNorthRequiringAnotherFile from './fixtures/iid-update/project-north-with-p1-requiring-north-and-another-file.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import projectWestAtRevisionB from './fixtures/project-west-at-revision-b-with-bay1-p1-requiring-revision-a.xml?raw'
import { reportOrFail } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { runSclTestCases } from '@/v2019C1/test'

import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine/decision-policy.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const NORTH = 'f5000000-0000-4000-8000-000000000101'
const WEST = 'f0000000-0000-4000-8000-000000000101'
const OTHER = 'f0000000-0000-4000-8000-000000000007'
const ANOTHER_NORTH = 'f5000000-0000-4000-8000-000000000909'
const P1 = '/default:SCL/default:IED[@name="P1"]'
const P1_REQUIRES_NORTH_1_B = `${P1}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=1]/default:MinRequestedSCDFile[@fileUuid="${NORTH}"][@version="1"][@revision="B"]`
const P1_REQUIRES_NO_FILE = `${P1}/default:MinRequestedSCDFiles`

type ActorParams = Pick<SclTest.ActParams<SclTest.BaseXmlTestCase>, 'project'> & {
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
}

/** What the case does with P1's IID; returns the groups of the report it made (`<change> <tag>`), none without one. */
type Actor = (params: ActorParams) => Promise<string[]>

type ActedCase = SclTest.BaseXmlTestCase & {
	actor: Actor
	/** The groups of the report, and P1's entries after the case acted. */
	expected: { groups: string[]; entries: string[] }
}

function linesOf(report: DiffReport): string[] {
	return allGroups(report).map((group) => `${group.change} ${group.primary.tagName}`)
}

async function reported(
	params: ActorParams & { decisionPolicy?: DecisionPolicy },
): Promise<{ update: Awaited<ReturnType<typeof iidUpdateOfP1>>; report: DiffReport }> {
	const { project, target, sourceXml, decisionPolicy } = params
	const update = await iidUpdateOfP1({ project, target, sourceXml })
	const report = await reportOrFail(target.query.lifecycle.report({ ...update, decisionPolicy }))
	return { update, report }
}

async function appliedWith(
	params: ActorParams & {
		decisionPolicy?: DecisionPolicy
		decide: ((report: DiffReport) => DecisionMap) | undefined
	},
): Promise<string[]> {
	const { target, decide } = params
	const { update, report } = await reported(params)
	const resolution = decide ? { decisions: decide(report) } : undefined
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({ ...update, report, resolution })
	})
	return linesOf(report)
}

async function reportOnly(params: ActorParams): Promise<string[]> {
	const { report } = await reported(params)
	return linesOf(report)
}

function acceptingEveryGroup(params: ActorParams): Promise<string[]> {
	return appliedWith({
		...params,
		decide: (report) => everyGroup({ report, decision: 'accept' }),
	})
}

function withNoDecision(params: ActorParams): Promise<string[]> {
	return appliedWith({ ...params, decide: () => new Map() })
}

function everyChangeWithoutResolution(params: ActorParams): Promise<string[]> {
	return appliedWith({ ...params, decisionPolicy: 'every-change', decide: undefined })
}

function asEachGroupSuggests(params: ActorParams): Promise<string[]> {
	return appliedWith({ ...params, decide: asSuggested })
}

async function directlyWithoutReport(params: ActorParams): Promise<string[]> {
	await updateP1Directly({ ...params, withReport: false })
	return []
}

async function directlyWithReportAndNoDecision(params: ActorParams): Promise<string[]> {
	await updateP1Directly({ ...params, withReport: true })
	return []
}

async function actOn(params: SclTest.ActParams<ActedCase>): Promise<SclTest.ActResult> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const groups = await testCase.actor({ project, target, sourceXml: testCase.sourceXml })
	const entries = await entriesOf({ query: target.query, iedName: 'P1' })
	expect({ groups, entries }).toEqual(testCase.expected)
	return { assertOn: 'target' }
}

type WarnedCase = SclTest.BaseXmlTestCase & { decisionPolicy?: DecisionPolicy }

// The IED's entry for the project's own file is the project's: never listed, the IID's other revision told as a warning.
describe('query.lifecycle.report - P1 s IID naming North at an older revision than P1 s entry', () => {
	const testCases: SclTest.TestCases<WarnedCase> = {
		'P1 s IID naming North at revision A, reported under the default policy → no group, one min-requested-scd-not-met naming revision B required and revision A named':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
			},
		'P1 s IID naming North at revision A, reported under every-change → no group, one min-requested-scd-not-met naming revision B required and revision A named':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
			},
	}

	async function act(params: SclTest.ActParams<WarnedCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { report } = await reported({
			project,
			target,
			sourceXml: testCase.sourceXml,
			decisionPolicy: testCase.decisionPolicy,
		})
		const notMet = (report.warnings ?? []).filter(
			(warning) => warning.code === 'min-requested-scd-not-met',
		)
		expect({ groups: linesOf(report), notMet }).toEqual({
			groups: [],
			notMet: [
				{
					code: 'min-requested-scd-not-met',
					instance: { tagName: 'IED', id: 'p1' },
					required: { fileUuid: NORTH, version: '1', revision: 'B' },
					named: { version: '1', revision: 'A' },
				},
			],
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Whichever way the update is written, the project's own entry keeps the revision the project gave it.
describe('tx.lifecycle.apply and update.ied - P1 s IID naming North at revision A, P1 requiring revision B', () => {
	const keptAtB = { groups: [], entries: [`${NORTH} 1 B`] }
	const testCases: SclTest.TestCases<ActedCase> = {
		'that IID reported and applied every group accepted → no group, P1 still requiring North at revision B and its IEDSourceFiles unchanged':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
				actor: acceptingEveryGroup,
				expected: keptAtB,
				expectedQueries: [
					P1_REQUIRES_NORTH_1_B,
					`${P1}/default:IEDSourceFiles[count(default:SclFileReference)=1]/default:SclFileReference[@fileType="ICD"]`,
				],
				unexpectedQueries: ['//default:SclFileReference[@fileType="IID"]'],
			},
		'that IID reported and applied with an empty decision map → P1 still requiring North at revision B':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
				actor: withNoDecision,
				expected: keptAtB,
				expectedQueries: [P1_REQUIRES_NORTH_1_B],
			},
		'that IID reported under every-change and applied with no resolution → no group, P1 still requiring North at revision B':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
				actor: everyChangeWithoutResolution,
				expected: keptAtB,
				expectedQueries: [P1_REQUIRES_NORTH_1_B],
			},
		'that IID written by update.ied given no report → P1 still requiring North at revision B': {
			// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
			sourceXml: iidFromRevisionA,
			targetXml: projectNorth,
			actor: directlyWithoutReport,
			expected: keptAtB,
			expectedQueries: [P1_REQUIRES_NORTH_1_B],
		},
		'that IID written by update.ied given its report and no decisions → P1 still requiring North at revision B':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
				actor: directlyWithReportAndNoDecision,
				expected: keptAtB,
				expectedQueries: [P1_REQUIRES_NORTH_1_B],
			},
	}

	runSclTestCases.withExport({ testCases, act: actOn })
})

// An IED requiring no file of the project is not made to require one by its IID.
describe('tx.lifecycle.apply and update.ied - P1 s IID naming North at revision A, P1 requiring no file', () => {
	const none = { groups: [], entries: [] }
	const testCases: SclTest.TestCases<ActedCase> = {
		'that IID reported on a P1 requiring no file → no group': {
			// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
			sourceXml: iidFromRevisionA,
			targetXml: projectNorthRequiringNoFile,
			actor: reportOnly,
			expected: none,
			unexpectedQueries: [P1_REQUIRES_NO_FILE],
		},
		'that IID applied every group accepted on a P1 requiring no file → no MinRequestedSCDFile under P1':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorthRequiringNoFile,
				actor: acceptingEveryGroup,
				expected: none,
				unexpectedQueries: [P1_REQUIRES_NO_FILE],
			},
		'that IID written by update.ied given no report on a P1 requiring no file → no MinRequestedSCDFile under P1':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorthRequiringNoFile,
				actor: directlyWithoutReport,
				expected: none,
				unexpectedQueries: [P1_REQUIRES_NO_FILE],
			},
	}

	runSclTestCases.withExport({ testCases, act: actOn })
})

// An entry for another file is compared as any element; the project's own beside it is never listed nor removed.
describe('tx.lifecycle.apply - P1 s IID and the entries for other files', () => {
	const testCases: SclTest.TestCases<ActedCase> = {
		'P1 s IID naming only another file of the name North, reported → one group adding that entry': {
			// the IID names only a file of the name North with another uuid (...0909); P1 requires North at revision B
			sourceXml: iidNamingNoProjectFile,
			targetXml: projectNorth,
			actor: reportOnly,
			expected: { groups: ['added MinRequestedSCDFile'], entries: [`${NORTH} 1 B`] },
			expectedQueries: [P1_REQUIRES_NORTH_1_B],
		},
		'P1 s IID naming only another file of the name North, applied every group accepted → P1 requiring North at revision B beside that file':
			{
				// the IID names only a file of the name North with another uuid (...0909); P1 requires North at revision B
				sourceXml: iidNamingNoProjectFile,
				targetXml: projectNorth,
				actor: acceptingEveryGroup,
				expected: {
					groups: ['added MinRequestedSCDFile'],
					entries: [`${NORTH} 1 B`, `${ANOTHER_NORTH} 1 B`],
				},
				expectedQueries: [
					`${P1}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=2]`,
				],
			},
		'P1 requiring North at revision B and Other, its IID naming North at revision A only, applied as each group suggests → one group removing the entry for Other, suggested skip, and P1 requiring North at revision B and Other':
			{
				// the IID names North at revision A; P1 requires North at revision B, or no file when the project says so
				sourceXml: iidFromRevisionA,
				targetXml: projectNorthRequiringAnotherFile,
				actor: asEachGroupSuggests,
				expected: {
					groups: ['target-only MinRequestedSCDFile'],
					entries: [`${NORTH} 1 B`, `${OTHER} 2 B`],
				},
				expectedQueries: [
					`${P1}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=2]`,
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actOn })
})

// The hooks stamp the project's own entry when the update writes a configuration change; the IID's revision never does.
describe('tx.lifecycle.apply - P1 s IID naming North at revision A and binding an input, North at revision C', () => {
	const testCases: SclTest.TestCases<ActedCase> = {
		'that IID applied every group accepted → the input written and P1 requiring North at revision C':
			{
				// the IID names North at revision A and binds an input to X; North is at revision C, P1 requires revision B
				sourceXml: iidFromRevisionABindingAnInputToX,
				targetXml: projectNorthAtRevisionC,
				actor: acceptingEveryGroup,
				expected: { groups: ['added Inputs'], entries: [`${NORTH} 1 C`] },
				expectedQueries: [`${P1}//default:ExtRef[@intAddr="FromX"][@iedName="X"]`],
			},
	}

	runSclTestCases.withExport({ testCases, act: actOn })
})

type IcdCase = SclTest.BaseXmlTestCase & {
	expected: { nodes: number; entries: string[] }
}

// The update of a template's instance from a newer ICD leaves the instance's entry for the project's file to the project.
describe('tx.lifecycle.apply - BAY1_P1 updated from an ICD naming West at version 0', () => {
	const testCases: SclTest.TestCases<IcdCase> = {
		'the ICD of P1 gaining a GSE for gcb1 and naming West at version 0 revision Z, BAY1_P1 requiring West at revision A and West at revision B, applied every group accepted → no MinRequestedSCDFile in the report and BAY1_P1 requiring West at revision B':
			{
				// the ICD names West at version 0 revision Z and gains a GSE for gcb1; West is at revision B, BAY1_P1 requires revision A
				sourceXml: icdGainingAGseRequiringWestAtVersion0,
				targetXml: projectWestAtRevisionB,
				expected: { nodes: 0, entries: [`${WEST} 1 B`] },
				expectedQueries: ['/default:SCL/default:IED[@name="BAY1_P1"]/default:MinRequestedSCDFiles'],
			},
	}

	async function act(params: SclTest.ActParams<IcdCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const update: LifecycleTarget = {
			verb: 'ied',
			sourceQuery,
			ref,
			anchor,
			targetInstance: { tagName: 'IED', id: 'bay1-p1' },
		}
		const report = await reportOrFail(target.query.lifecycle.report(update))
		const decisions = everyGroup({ report, decision: 'accept' })
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...update, report, resolution: { decisions } })
		})
		const nodes = minRequestedNodesOf(report).length
		const entries = await entriesOf({ query: target.query, iedName: 'BAY1_P1' })
		expect({ nodes, entries }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
