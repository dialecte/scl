import applicationsXml from './fixtures/applications-with-functions-to-move.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { MoveReport, ReportMoveParams } from './move.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// applications-with-functions-to-move.xml: see apply-move-application.test.ts

function ref<GenericTag extends Scl.ElementsOf>(tagName: GenericTag, id: string) {
	return { tagName, id } as Scl.Ref<GenericTag>
}

/** What a report tells of the Functions that follow and those that stay, for a person. */
function describeFollowers(report: MoveReport): {
	followers: string[]
	staying: string[]
	refusals: string[]
	nothingToMove: boolean
	/** The element and its followers, as the summary counts them. */
	summaryMoved: number
	/** The records the whole move carries, followers included. */
	subtreeSize: number
} {
	return {
		followers: (report.move?.followers ?? []).map(
			(follower) =>
				`${follower.element.id}: ${follower.from.id} → ${follower.to.id} (${follower.subtreeSize})${follower.keyTaken ? ` renamed ${follower.keyTaken.proposed.name}` : ''}`,
		),
		staying: (report.move?.staying ?? []).map(
			(stays) =>
				`${stays.element.id} shared with ${stays.sharedWith.map((other) => other.id).join(' ')}`,
		),
		refusals: report.refusals.map((refusal) => refusal.key),
		nothingToMove: report.nothingToMove === true,
		summaryMoved: report.summary.moved,
		subtreeSize: report.move?.subtreeSize ?? 0,
	}
}

// The report lists the Functions that move with the Application and those that stay, before anything is written, and
// equals what the apply then does.
describe('tx.lifecycle.reportMove - an Application and the Functions it composes', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & {
		move: ReportMoveParams
		expected: ReturnType<typeof describeFollowers>
	}
	const NONE = {
		followers: [],
		staying: [],
		refusals: [],
		nothingToMove: false,
		summaryMoved: 1,
		subtreeSize: 0,
	}

	const testCases: SclTest.TestCases<ReportedCase> = {
		'A6 to VL2 → F5 follows from B1 to VL2/B1': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('VoltageLevel', 'vl2') },
			expected: { ...NONE, followers: ['f5: b1 → vl2-b1 (1)'], summaryMoved: 2, subtreeSize: 5 },
		},
		'A11 to VL2 → F6 follows with its SubFunction (2 records)': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a11'), parent: ref('VoltageLevel', 'vl2') },
			expected: { ...NONE, followers: ['f6: b1 → vl2-b1 (2)'], summaryMoved: 2, subtreeSize: 6 },
		},
		'A1 to VL2 → F1 (SF1 composed by A10) and F2 (composed by A2) stay, nothing follows': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a1'), parent: ref('VoltageLevel', 'vl2') },
			expected: { ...NONE, staying: ['f1 shared with a10', 'f2 shared with a2'], subtreeSize: 5 },
		},
		'A2 to VL2, its only Function shared with A1 → F2 stays, nothing follows': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a2'), parent: ref('VoltageLevel', 'vl2') },
			expected: { ...NONE, staying: ['f2 shared with a1'], subtreeSize: 4 },
		},
		'A7 to VL2 → no follower': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a7'), parent: ref('VoltageLevel', 'vl2') },
			expected: { ...NONE, subtreeSize: 1 },
		},
		'A6 to VL1, the parent it has → a reorder as today, no follower (F5 stays on B1)': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('VoltageLevel', 'vl1') },
			expected: { ...NONE, subtreeSize: 4 },
		},
		'A6 to F1, a parent the definition does not admit → INVALID_PARENT_CHILD, no follower': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('Function', 'f1') },
			expected: { ...NONE, refusals: ['INVALID_PARENT_CHILD'], summaryMoved: 0 },
		},
		// VL3 holds a Function named F5
		'A6 to VL3 → F5 follows under VL3 itself, its name taken there, F5_1 proposed': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('VoltageLevel', 'vl3') },
			expected: {
				...NONE,
				followers: ['f5: b1 → vl3 (1) renamed F5_1'],
				summaryMoved: 2,
				subtreeSize: 5,
			},
		},
		'A11 to the Line LN1 → F6 follows under LN1 itself': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a11'), parent: ref('Line', 'ln1') },
			expected: { ...NONE, followers: ['f6: b1 → ln1 (2)'], summaryMoved: 2, subtreeSize: 6 },
		},
		'A6 to the bay VL1/B3 → F5 follows under B3': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('Bay', 'b3') },
			expected: { ...NONE, followers: ['f5: b1 → b3 (1)'], summaryMoved: 2, subtreeSize: 5 },
		},
		// F5 sits on B1 already
		'A6 to the bay VL1/B1, where F5 already is → no follower': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('Bay', 'b1') },
			expected: { ...NONE, subtreeSize: 4 },
		},
		'A6 to VL2, the row of VL1 chosen to be created → OPTION_NOT_AVAILABLE, nothing staged': {
			sourceXml: applicationsXml,
			move: {
				ref: ref('Application', 'a6'),
				parent: ref('VoltageLevel', 'vl2'),
				decisionMappings: new Map([['vl1', { create: {} }]]),
			},
			expected: { ...NONE, refusals: ['OPTION_NOT_AVAILABLE'], summaryMoved: 0 },
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
		let reported: ReturnType<typeof describeFollowers> | undefined
		await source
			.prepare(async function reportTheMove(tx) {
				const report = await tx.lifecycle.reportMove(testCase.move)
				reported = describeFollowers(report)
			})
			.then((prepared) => prepared.discard())
		expect(reported).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
