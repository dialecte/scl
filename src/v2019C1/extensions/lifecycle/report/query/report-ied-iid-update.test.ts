import iidBindingToX from '../../update/transaction/fixtures/iid-update/iid-p1-binding-an-input-to-x.xml?raw'
import iidDroppingPtoc1 from '../../update/transaction/fixtures/iid-update/iid-p1-dropping-ptoc1.xml?raw'
import iidFromRevisionA from '../../update/transaction/fixtures/iid-update/iid-p1-from-revision-a.xml?raw'
import iidFromRevisionB from '../../update/transaction/fixtures/iid-update/iid-p1-from-revision-b.xml?raw'
import iidGainingPtoc2 from '../../update/transaction/fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidNamingNoProjectFile from '../../update/transaction/fixtures/iid-update/iid-p1-naming-no-project-file.xml?raw'
import iidOwnerNorth from '../../update/transaction/fixtures/iid-update/iid-p1-owner-north.xml?raw'
import iidOwnerSouthDataflow from '../../update/transaction/fixtures/iid-update/iid-p1-owner-south-dataflow.xml?raw'
import iidOwnerSouth from '../../update/transaction/fixtures/iid-update/iid-p1-owner-south.xml?raw'
import iidWithASubstation from '../../update/transaction/fixtures/iid-update/iid-p1-with-a-substation.xml?raw'
import iidWithoutOwner from '../../update/transaction/fixtures/iid-update/iid-p1-without-owner.xml?raw'
import projectOwnedBySouth from '../../update/transaction/fixtures/iid-update/project-north-with-p1-owned-by-south.xml?raw'
import projectRequiringNoFile from '../../update/transaction/fixtures/iid-update/project-north-with-p1-requiring-no-file.xml?raw'
import projectNorth from '../../update/transaction/fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { reportOrFail } from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine/decision-policy.types'
import type {
	DecisionGroup,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }
const NORTH_FILE_UUID = 'f5000000-0000-4000-8000-000000000101'

type ReportCase = SclTest.BaseXmlTestCase & {
	decisionPolicy?: DecisionPolicy
	expected: unknown
}

// An IID updating P1 lists its changes as any fork lists them, the decision policy the consumer's.
describe('query.lifecycle.report - what an IID updating P1 lists', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID gaining PTOC2 under every-change → one group adding PTOC2, waiting no-default, needsDecisions, owned by the IED tool':
			{
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expected: {
					needsDecisions: true,
					groups: [
						{
							group: 'added LN',
							// the policy's waiting group suggests nothing taken
							suggestedAction: 'skip',
							requiresDecision: 'no-default',
							ownership: { owners: ['ied-tool'] },
						},
					],
				},
			},
		'the same report under the default policy → the PTOC2 group at its suggested action, as any fork reports it':
			{
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				// an update of an IED holding changes is decided by the consumer, whatever the policy
				expected: {
					needsDecisions: true,
					groups: [
						{
							group: 'added LN',
							suggestedAction: 'accept',
							requiresDecision: undefined,
							ownership: { owners: ['ied-tool'] },
						},
					],
				},
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		const { report } = await reportOf({ project, target, testCase })
		expect({
			needsDecisions: report.needsDecisions,
			groups: allGroups(report).map(describeGroup),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The owner and the engineering right are the project's: never a change, a warning when the IID names another.
describe('query.lifecycle.report - the owner and engineering right an IID names', () => {
	type OwnershipCase = ReportCase & {
		/** The ied-ownership-taken warnings, each naming the IID's IED. */
		expected: Record<string, string>[]
	}

	const testCases: SclTest.TestCases<OwnershipCase> = {
		'P1 s IID naming the owner South and the dataflow right → no group for either, one ied-ownership-taken naming both':
			{
				sourceXml: iidOwnerSouthDataflow,
				targetXml: projectNorth,
				expected: [{ code: 'ied-ownership-taken', engRight: 'dataflow', owner: 'South' }],
			},
		'P1 s IID naming the project s Header id as owner → no group, no ied-ownership-taken': {
			sourceXml: iidOwnerNorth,
			targetXml: projectNorth,
			expected: [],
		},
		'P1 s IID naming no owner → no group, no ied-ownership-taken': {
			sourceXml: iidWithoutOwner,
			targetXml: projectNorth,
			expected: [],
		},
		'P1 owned by South, its IID naming the owner South → no group, no ied-ownership-taken': {
			sourceXml: iidOwnerSouth,
			targetXml: projectOwnedBySouth,
			expected: [],
		},
		'P1 owned by South, its IID naming the owner South and the dataflow right → no group, one ied-ownership-taken naming the dataflow right only':
			{
				// the owner is P1's own, the partial right the project keeps its own of is told
				sourceXml: iidOwnerSouthDataflow,
				targetXml: projectOwnedBySouth,
				expected: [{ code: 'ied-ownership-taken', engRight: 'dataflow' }],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<OwnershipCase>): Promise<void> {
		const { report, ref } = await reportOf({ project, target, testCase })
		const taken = (report.warnings ?? []).filter(
			(warning) => warning.code === 'ied-ownership-taken',
		)
		const expected = testCase.expected.map((warning) => ({ ...warning, ied: ref }))
		expect({ groups: allGroups(report).length, taken }).toEqual({ groups: 0, taken: expected })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What the update changes in other IEDs is listed with the groups bringing it; an input the IID binds is the system tool's.
describe('query.lifecycle.report - the other IEDs an IID updating P1 reaches', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID dropping PTOC1, whose Op SUB1 receives through GCB1 → SUB1 s In1 listed with the removals of PTOC1 and of DS1 s entry naming it':
			{
				sourceXml: iidDroppingPtoc1,
				targetXml: projectNorth,
				expected: { 'sub1-in1': ['FCDA', 'LN'], 'sub1-in2': ['LN'], ptoc1Flags: 'referenced-data' },
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		const { report } = await reportOf({ project, target, testCase })
		const groups = allGroups(report)
		function tagOf(groupId: string): string | undefined {
			return groups.find((group) => group.id === groupId)?.primary.tagName
		}
		function bringing(id: string): (string | undefined)[] {
			return (report.otherIedImpacts ?? [])
				.filter((impact) => impact.element.id === id)
				.map((impact) => tagOf(impact.groupId))
				.sort()
		}
		const ptoc1Removal = groups.find((group) => group.primary.instanceRef?.id === 'p1-ptoc1')
		expect({
			'sub1-in1': bringing('sub1-in1'),
			'sub1-in2': bringing('sub1-in2'),
			ptoc1Flags: ptoc1Removal?.ownership?.iedToolMayNot?.find(
				(flag) => flag === 'referenced-data',
			),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A direct input of another IED naming what the update removes is listed with the group removing it, flagged for it.
describe('query.lifecycle.report - a direct input of SUB1 naming what an IID updating P1 removes', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID dropping PTOC1 that SUB1 s direct input In2 names → the group listing In2 flagged referenced-data':
			{
				sourceXml: iidDroppingPtoc1,
				targetXml: projectNorth,
				expected: [true],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		const { report } = await reportOf({ project, target, testCase })
		const groups = allGroups(report)
		const flagged = (report.otherIedImpacts ?? [])
			.filter((impact) => impact.element.id === 'sub1-in2')
			.map((impact) => groups.find((group) => group.id === impact.groupId))
			.map((group) => group?.ownership?.iedToolMayNot?.includes('referenced-data') ?? false)
		expect(flagged).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('query.lifecycle.report - an input an IID binds to an IED the project lacks', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID binding an input to X → the input listed owned by the system tool, flagged data-flow, undecided, no binding cut':
			{
				// X is no IED of North
				sourceXml: iidBindingToX,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expected: {
					group: {
						requiresDecision: 'no-default',
						// the input the IED tool makes, its binding the system tool's
						ownership: { owners: ['ied-tool', 'system-tool'], iedToolMayNot: ['data-flow'] },
					},
					warnings: [],
				},
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		const { report } = await reportOf({ project, target, testCase })
		const input = allGroups(report).find((group) =>
			[group.primary, ...group.companions].some((node) => holds({ node, tagName: 'ExtRef' })),
		)
		expect({
			group: input && { requiresDecision: input.requiresDecision, ownership: input.ownership },
			warnings: (report.warnings ?? []).map((warning) => warning.code),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IED's own entry for the project's file, which the hooks keep at the revision of its last edit, against the IID's.
describe('query.lifecycle.report - the minimum project file an IID names', () => {
	const required = { fileUuid: NORTH_FILE_UUID, version: '1', revision: 'B' }
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID naming North at revision A, P1 s entry at revision B → one min-requested-scd-not-met, the required file and the one named':
			{
				sourceXml: iidFromRevisionA,
				targetXml: projectNorth,
				expected: [
					{
						code: 'min-requested-scd-not-met',
						instance: P1,
						required,
						named: { version: '1', revision: 'A' },
					},
				],
			},
		'P1 s IID naming no file of the project → one min-requested-scd-not-met without named': {
			sourceXml: iidNamingNoProjectFile,
			targetXml: projectNorth,
			expected: [{ code: 'min-requested-scd-not-met', instance: P1, required }],
		},
		'P1 s IID naming North at the revision P1 s entry names → no min-requested-scd-not-met': {
			sourceXml: iidFromRevisionB,
			targetXml: projectNorth,
			expected: [],
		},
		'P1 holding no entry for the project → no min-requested-scd-not-met': {
			sourceXml: iidFromRevisionA,
			targetXml: projectRequiringNoFile,
			expected: [],
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		const { report } = await reportOf({ project, target, testCase })
		const notMet = (report.warnings ?? []).filter(
			(warning) => warning.code === 'min-requested-scd-not-met',
		)
		expect(notMet).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IID's process part is no part of the update: told as for a first placement of its IED.
describe('query.lifecycle.report - an IID updating P1 beside a process part', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID holding a substation part with an LNode → process-section-not-placed, no group': {
			sourceXml: iidWithASubstation,
			targetXml: projectNorth,
			expected: {
				groups: 0,
				warnings: [{ code: 'process-section-not-placed', fileType: 'IID', lnodes: 1 }],
			},
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		const { report } = await reportOf({ project, target, testCase })
		expect({ groups: allGroups(report).length, warnings: report.warnings ?? [] }).toEqual(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The report of the update of P1 from the case's IID, imported under an IID's name. */
async function reportOf(params: {
	project: SclTest.ActParams<ReportCase>['project']
	target: SclTest.ActParams<ReportCase>['target']
	testCase: ReportCase
}): Promise<{ report: DiffReport; ref: Scl.Ref<'IED'> }> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const report = await reportOrFail(
		target.query.lifecycle.report({
			verb: 'ied',
			scenario: 'fork',
			sourceQuery,
			ref,
			anchor,
			targetInstance: P1,
			decisionPolicy: testCase.decisionPolicy,
		}),
	)
	return { report, ref }
}

/** A group as the consumer reads it: its change and primary tag, its action, why it waits, who owns it. */
function describeGroup(group: DecisionGroup) {
	return {
		group: `${group.change} ${group.primary.tagName}`,
		suggestedAction: group.suggestedAction,
		requiresDecision: group.requiresDecision,
		ownership: group.ownership,
	}
}

/** Whether a node or a node below it is of a tag. */
function holds(params: { node: DiffNode; tagName: string }): boolean {
	const { node, tagName } = params
	return node.tagName === tagName || node.children.some((child) => holds({ node: child, tagName }))
}
