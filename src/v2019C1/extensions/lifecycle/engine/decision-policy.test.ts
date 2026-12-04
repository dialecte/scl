import { assertDecisionPolicyKept, withDecisionPolicy } from './decision-policy'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { DecisionPolicy } from './decision-policy.types'
import type { DecisionGroup, DecisionMap, DiffReport } from './diff.types'
import type { SclTest } from '@/v2019C1/test'

/** A value the template changes, nothing keeping it from its suggested action. */
const free: DecisionGroup = {
	id: 'Val:tmo-t',
	change: 'modified',
	title: 'modified Val',
	primary: { change: 'modified', tagName: 'Val', children: [] },
	companions: [],
	dependsOn: [],
	suggestedAction: 'accept',
}

/** A value the template changes outside what its type now allows: it waits for a decision of its own. */
const waiting: DecisionGroup = {
	id: 'Val:ctl-t',
	change: 'modified',
	title: 'modified Val',
	primary: { change: 'modified', tagName: 'Val', children: [] },
	companions: [],
	dependsOn: [],
	suggestedAction: 'skip',
	requiresDecision: 'value-outside-enumeration',
}

const forcedRemoval: DecisionGroup = {
	id: 'FCDA:entry-t',
	change: 'removed',
	title: 'removed FCDA',
	primary: { change: 'removed', tagName: 'FCDA', forced: true, children: [] },
	companions: [],
	dependsOn: [],
	suggestedAction: 'accept',
	forced: true,
}

/** A first placement's report: on the fast track, its groups taking their suggested actions. */
const firstPlacement: DiffReport = {
	instances: [
		{
			title: 'Prot',
			linked: false,
			upToDate: false,
			tree: { change: 'added', tagName: 'Function', children: [] },
			groups: [free, waiting, forcedRemoval],
			mappings: [],
		},
	],
	needsDecisions: false,
	summary: { added: 1, removed: 0, modified: 0, moved: 0, kept: 0 },
	mappings: [],
	templateInstances: [],
}

/** An update's report finding nothing changed: no group, on the fast track. */
const nothingChanged: DiffReport = {
	instances: [
		{
			rootRef: { tagName: 'Function', id: 'prot-t' },
			title: 'Prot',
			linked: true,
			upToDate: true,
			tree: { change: 'unchanged', tagName: 'Function', children: [] },
			groups: [],
			mappings: [],
		},
	],
	needsDecisions: false,
	summary: { added: 0, removed: 0, modified: 0, moved: 0, kept: 0 },
	mappings: [],
	templateInstances: [{ tagName: 'Function', id: 'prot-t' }],
}

describe('the report under a decision policy', () => {
	type TestCase = SclTest.BaseTestCase & {
		report: DiffReport
		decisionPolicy?: DecisionPolicy
		expected: Pick<DiffReport, 'decisionPolicy' | 'needsDecisions'> & { groups: DecisionGroup[] }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'no policy → the groups as made, the fast track kept, the default recorded': {
			report: firstPlacement,
			expected: {
				decisionPolicy: 'default',
				needsDecisions: false,
				groups: [free, waiting, forcedRemoval],
			},
		},
		'every-change → the free group waits with no default, the waiting one keeps its reason, the forced removal stays suggested accept with no decision, decisions needed':
			{
				report: firstPlacement,
				decisionPolicy: 'every-change',
				expected: {
					decisionPolicy: 'every-change',
					needsDecisions: true,
					groups: [
						{ ...free, suggestedAction: 'skip', requiresDecision: 'no-default' },
						waiting,
						forcedRemoval,
					],
				},
			},
		'every-change on an update changing nothing → no decision needed, every-change recorded': {
			report: nothingChanged,
			decisionPolicy: 'every-change',
			expected: { decisionPolicy: 'every-change', needsDecisions: false, groups: [] },
		},
	}

	function act(testCase: TestCase): void {
		const report = withDecisionPolicy({
			report: testCase.report,
			decisionPolicy: testCase.decisionPolicy,
		})
		const { decisionPolicy, needsDecisions } = report
		const groups = report.instances.flatMap((instance) => instance.groups)
		expect({ decisionPolicy, needsDecisions, groups }).toEqual(testCase.expected)
	}

	runSclTestCases.generic(testCases, act)
})

describe("decisions under the report's decision policy", () => {
	type TestCase = SclTest.BaseTestCase & {
		/** The policy the report records, as read back from a file: none, or any string. */
		recorded: string | undefined
		decisions: DecisionMap
		expected: { refused?: { key: string | undefined; meta: unknown } }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'every-change, a group left out → refused, naming it': {
			recorded: 'every-change',
			decisions: new Map([['Val:ctl-t', 'skip']]),
			expected: { refused: { key: 'DECISION_REQUIRED', meta: { groupIds: ['Val:tmo-t'] } } },
		},
		'every-change, every group named → taken': {
			recorded: 'every-change',
			decisions: new Map([
				['Val:tmo-t', 'accept'],
				['Val:ctl-t', 'skip'],
			]),
			expected: {},
		},
		'default, a group left out → taken': {
			recorded: 'default',
			decisions: new Map([['Val:ctl-t', 'skip']]),
			expected: {},
		},
		'no policy recorded, a group left out → taken as the default': {
			recorded: undefined,
			decisions: new Map([['Val:ctl-t', 'skip']]),
			expected: {},
		},
		'a policy the engine does not offer → refused with OPTION_NOT_AVAILABLE': {
			recorded: 'unknown',
			decisions: new Map([['Val:ctl-t', 'skip']]),
			expected: {
				refused: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'decisionPolicy', value: 'unknown' },
				},
			},
		},
	}

	async function act(testCase: TestCase): Promise<void> {
		// a report read back from a file: its policy is whatever the file says
		const report = { ...firstPlacement, decisionPolicy: testCase.recorded } as DiffReport
		const outcome = await Promise.resolve()
			.then(function check() {
				assertDecisionPolicyKept({ report, groups: [free, waiting], decisions: testCase.decisions })
				return {}
			})
			.catch(function refusal(error: unknown) {
				const refused = toDialecteError(error)
				return { refused: { key: refused?.key, meta: refused?.meta } }
			})
		expect(outcome).toEqual(testCase.expected)
	}

	runSclTestCases.generic(testCases, act)
})
