import { everyGroup, iidUpdateOfP1 } from './__tests__/iid-connection-update-test-steps'
import { updateP1Directly } from './__tests__/iid-direct-update-test-steps'
import { entriesOf, minRequestedNodesOf } from './__tests__/project-file-entry-test-steps'
import iidRequiringNoFile from './fixtures/iid-update/iid-p1-requiring-no-file.xml?raw'
import iidRequiringNorthAndAnotherFile from './fixtures/iid-update/iid-p1-requiring-north-and-another-file.xml?raw'
import projectNorthRequiringNoFile from './fixtures/iid-update/project-north-with-p1-requiring-no-file.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import { reportOrFail } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const NORTH = 'f5000000-0000-4000-8000-000000000101'
const OTHER = 'f0000000-0000-4000-8000-000000000007'
const P1 = '/default:SCL/default:IED[@name="P1"]'
const P1_REQUIRES_NORTH_1_B = `${P1}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=1]/default:MinRequestedSCDFile[@fileUuid="${NORTH}"][@version="1"][@revision="B"]`
const P1_REQUIRES_OTHER_ALONE = `${P1}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=1]/default:MinRequestedSCDFile[@fileUuid="${OTHER}"][@version="2"][@revision="B"]`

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

async function reportOnly(params: ActorParams): Promise<string[]> {
	const update = await iidUpdateOfP1(params)
	const report = await reportOrFail(params.target.query.lifecycle.report(update))
	return linesOf(report)
}

/** The report's groups, then each `MinRequestedSCDFile` node it lists, as `<change> MinRequestedSCDFile <fileUuid>`. */
async function reportListingEntries(params: ActorParams): Promise<string[]> {
	const update = await iidUpdateOfP1(params)
	const report = await reportOrFail(params.target.query.lifecycle.report(update))
	const entries: string[] = []
	for (const node of minRequestedNodesOf(report)) {
		const record = node.sourceRef
			? await update.sourceQuery.any.getRecord(node.sourceRef)
			: undefined
		const fileUuid = record ? readAttribute({ record, name: 'fileUuid', defaults: 'none' }) : ''
		entries.push(`${node.change} MinRequestedSCDFile ${fileUuid}`)
	}
	return [...linesOf(report), ...entries]
}

async function acceptingEveryGroup(params: ActorParams): Promise<string[]> {
	const { target } = params
	const update = await iidUpdateOfP1(params)
	const report = await reportOrFail(target.query.lifecycle.report(update))
	const decisions = everyGroup({ report, decision: 'accept' })
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({ ...update, report, resolution: { decisions } })
	})
	return linesOf(report)
}

async function directlyWithoutReport(params: ActorParams): Promise<string[]> {
	await updateP1Directly({ ...params, withReport: false })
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

// An IID naming no project file leaves P1's entry for the project's own file, and the element holding it, to the project.
describe('tx.lifecycle.apply and update.ied - P1 s IID naming no project file, P1 requiring North only', () => {
	const keptAtB = { groups: [], entries: [`${NORTH} 1 B`] }
	const testCases: SclTest.TestCases<ActedCase> = {
		'P1 s IID with no MinRequestedSCDFiles, reported on a P1 requiring North only → no group': {
			// the IID holds no MinRequestedSCDFiles; P1 requires North at revision B only
			sourceXml: iidRequiringNoFile,
			targetXml: projectNorth,
			actor: reportOnly,
			expected: keptAtB,
			expectedQueries: [P1_REQUIRES_NORTH_1_B],
		},
		'P1 s IID with no MinRequestedSCDFiles, applied every group accepted on a P1 requiring North only → P1 still requiring North at revision B in its MinRequestedSCDFiles':
			{
				// the IID holds no MinRequestedSCDFiles; P1 requires North at revision B only
				sourceXml: iidRequiringNoFile,
				targetXml: projectNorth,
				actor: acceptingEveryGroup,
				expected: keptAtB,
				expectedQueries: [P1_REQUIRES_NORTH_1_B],
			},
		'P1 s IID with no MinRequestedSCDFiles, written by update.ied given no report on a P1 requiring North only → P1 still requiring North at revision B in its MinRequestedSCDFiles':
			{
				// the IID holds no MinRequestedSCDFiles; P1 requires North at revision B only
				sourceXml: iidRequiringNoFile,
				targetXml: projectNorth,
				actor: directlyWithoutReport,
				expected: keptAtB,
				expectedQueries: [P1_REQUIRES_NORTH_1_B],
			},
	}

	runSclTestCases.withExport({ testCases, act: actOn })
})

// A P1 requiring no file gains the IID's entries for other files, never one for the project's own file.
describe('tx.lifecycle.apply - P1 s IID naming North and Other, P1 requiring no file', () => {
	const testCases: SclTest.TestCases<ActedCase> = {
		'P1 s IID naming North and Other, reported on a P1 requiring no file → one group adding MinRequestedSCDFiles holding the entry for Other alone':
			{
				// the IID names North at revision B and Other at version 2 revision B; P1 holds no MinRequestedSCDFiles
				sourceXml: iidRequiringNorthAndAnotherFile,
				targetXml: projectNorthRequiringNoFile,
				actor: reportListingEntries,
				expected: {
					groups: ['added MinRequestedSCDFiles', `added MinRequestedSCDFile ${OTHER}`],
					entries: [],
				},
				unexpectedQueries: [`${P1}/default:MinRequestedSCDFiles`],
			},
		'P1 s IID naming North and Other, applied every group accepted on a P1 requiring no file → P1 requiring Other alone':
			{
				// the IID names North at revision B and Other at version 2 revision B; P1 holds no MinRequestedSCDFiles
				sourceXml: iidRequiringNorthAndAnotherFile,
				targetXml: projectNorthRequiringNoFile,
				actor: acceptingEveryGroup,
				expected: { groups: ['added MinRequestedSCDFiles'], entries: [`${OTHER} 2 B`] },
				expectedQueries: [P1_REQUIRES_OTHER_ALONE],
			},
	}

	runSclTestCases.withExport({ testCases, act: actOn })
})
