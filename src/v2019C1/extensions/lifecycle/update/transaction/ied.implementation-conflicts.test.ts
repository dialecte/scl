import xcbr1AsXswiKeepingUuids from './fixtures/icd-p3-version-2-keeping-the-uuids-xcbr1-as-xswi.xml?raw'
import xcbrWithoutPos from './fixtures/icd-p3-version-2-xcbr-type-without-pos.xml?raw'
import projectMappingData from './fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DecisionMap,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ProjectImplementationConflicts } from '@/v2019C1/extensions/lifecycle/ied/implementation-conflicts-query.types'
import type { SclTest } from '@/v2019C1/test'

const Q1_P3: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p3' }
const XCBR1: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-xcbr1' }

/** Every LNode of bay Q1 bound to Q1_P3 keeps the logical node it was bound to. */
const LNODES_KEEP_THEIR_BINDING = [
	'//default:Bay[@name="Q1"]/default:LNode[@uuid="e3000000-0000-4000-8000-000000000001"][@lnUuid="d3000000-0000-4000-8000-000000000005"]',
	'//default:Bay[@name="Q1"]/default:LNode[@uuid="e3000000-0000-4000-8000-000000000002"][@lnUuid="d3000000-0000-4000-8000-000000000006"]',
	'//default:Bay[@name="Q1"]/default:LNode[@uuid="e3000000-0000-4000-8000-000000000003"][@lnUuid="d3000000-0000-4000-8000-000000000008"]',
]

// What the report predicts holds once the update is applied: the query on the written project lists the report's
// conflicts, without the groups.
describe('tx.lifecycle.apply - an IED update leaving an LNode short of its specification, every group accepted', () => {
	type TestCase = SclTest.BaseXmlTestCase & { expected: ProjectImplementationConflicts }

	const testCases: SclTest.TestCases<TestCase> = {
		'the new XCBR type without Pos, every group accepted, then the query → the report conflict on DOS Pos, every LNode keeping its lnUuid':
			{
				// XCBR1 takes version 2's type, without Pos: the XCBR1 LNode's DOS Pos names data it no longer holds
				sourceXml: xcbrWithoutPos,
				targetXml: projectMappingData,
				expected: {
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: XCBR1,
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DOS', id: 'dos-pos' },
									logicalNode: XCBR1,
									dataPath: ['Pos'],
								},
							],
						},
					],
				},
				expectedQueries: LNODES_KEEP_THEIR_BINDING,
			},
		'XCBR1 now XSWI in a file keeping the uuids, every group accepted, then the query → the report ln-class conflict, the specified class surviving the binding re-stamp':
			{
				// the commit re-stamps the LNode's class from its logical node (XSWI); its specified naming keeps XCBR
				sourceXml: xcbr1AsXswiKeepingUuids,
				targetXml: projectMappingData,
				expected: {
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: XCBR1,
							ied: 'Q1_P3',
							mismatches: [{ kind: 'ln-class', specified: 'XCBR', implemented: 'XSWI' }],
						},
					],
				},
				expectedQueries: [
					...LNODES_KEEP_THEIR_BINDING,
					'//default:LNode[@uuid="e3000000-0000-4000-8000-000000000001"][@lnClass="XSWI"]//v2019C1:LNodeSpecNaming[@sLnClass="XCBR"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: Q1_P3,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroupBut({ report, skipped: undefined }) },
			})
		})
		await expect(
			reportedAndWritten({ report, written: target.query.lifecycle.implementationConflicts() }),
		).resolves.toEqual({ reported: testCase.expected, written: testCase.expected })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A conflict holds once every group it names is accepted: skipped, nothing is written that brings it.
describe('tx.lifecycle.apply - an IED update leaving an LNode short of its specification, its group skipped', () => {
	type TestCase = SclTest.BaseXmlTestCase & { expected: ProjectImplementationConflicts }

	const testCases: SclTest.TestCases<TestCase> = {
		'the new XCBR type without Pos, the XCBR1 group skipped and the others accepted, then the query → nothing listed':
			{
				// XCBR1 keeps the project's type, which holds Pos
				sourceXml: xcbrWithoutPos,
				targetXml: projectMappingData,
				expected: { specifications: [] },
				expectedQueries: [
					'//default:IED[@name="Q1_P3"]//default:LN[@lnClass="XCBR"][@lnType="P3_XCBR"]',
					'//default:LNodeType[@id="P3_XCBR"]/default:DO[@name="Pos"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: Q1_P3,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroupBut({ report, skipped: XCBR1.id }) },
			})
		})
		await expect(target.query.lifecycle.implementationConflicts()).resolves.toEqual(
			testCase.expected,
		)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Every group accepted, but the one whose primary is the project element `skipped`. */
function everyGroupBut(params: { report: DiffReport; skipped: string | undefined }): DecisionMap {
	const { report, skipped } = params
	return new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map(function decisionOf(group): [string, GroupDecision] {
				const skip = skipped !== undefined && group.primary.instanceRef?.id === skipped
				return [group.id, skip ? 'skip' : 'accept']
			}),
	)
}

/** The report's implementation conflicts without their groups, beside what the query lists on the written project. */
async function reportedAndWritten(params: {
	report: DiffReport
	written: Promise<ProjectImplementationConflicts>
}): Promise<{
	reported: ProjectImplementationConflicts | undefined
	written: ProjectImplementationConflicts
}> {
	const written = await params.written
	return { reported: withoutGroups(params.report), written }
}

/** The report's implementation conflicts without their groups, as the query on the written project lists them. */
function withoutGroups(report: DiffReport): ProjectImplementationConflicts | undefined {
	const { implementationConflicts } = report
	if (!implementationConflicts) return undefined
	return {
		specifications: implementationConflicts.specifications.map(
			({ groupIds: _groupIds, ...conflict }) => conflict,
		),
	}
}
