import substationXml from './fixtures/a-substation-to-cut-from.xml?raw'
import { commitMove, expectHistoryUntouched, expectOneHistoryStep } from './one-step-helpers'
import { HISTORY_CHECKS } from './one-step-helpers.constants'
import { F1_TO_B1, F1_TO_B2, F1_TO_B3 } from './one-step-move.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ApplyMoveParams } from '@/v2019C1/extensions/lifecycle/move/move.types'
import type { SclTest } from '@/v2019C1/test'

// a-substation-to-cut-from.xml: S1/VL1/B1 holds F1 (f1); B2 and S1/VL2/B3 are the Bays it is cut to.

// The helper is the guard of the rows beside it: a guard that cannot fail proves nothing.
describe('expectOneHistoryStep - holds for exactly one step', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'F1 to B2 → holds': { sourceXml: substationXml },
	}

	async function act({
		project,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const checked = expectOneHistoryStep({
			project,
			document: source,
			async operate() {
				await commitMove({ document: source, move: F1_TO_B2 })
			},
		})
		await expect(checked).resolves.toBeUndefined()
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An operation that is not exactly one step must fail it, each on the check that catches it.
describe('expectOneHistoryStep - fails an operation that is not exactly one step, on the check that catches it, never silently', () => {
	type GuardCase = SclTest.BaseXmlTestCase & {
		/** The cuts the operation commits, one commit each. */
		moves: ApplyMoveParams[]
		/** The check the helper must trip. */
		trips: string
	}

	const testCases: SclTest.TestCases<GuardCase> = {
		// one undo leaves F1 in B2, not where it was before
		'F1 to B2 then B3 (two steps, one visible) → the export after one undo differs': {
			sourceXml: substationXml,
			moves: [F1_TO_B2, F1_TO_B3],
			trips: HISTORY_CHECKS.undoRestores,
		},
		// B2, back to B1, B2: one undo gives back F1 in B1, the document from before, with two steps left to undo
		'F1 to B2, back to B1, to B2 (a step one undo hides) → canUndo after one undo': {
			sourceXml: substationXml,
			moves: [F1_TO_B2, F1_TO_B1, F1_TO_B2],
			trips: HISTORY_CHECKS.undoLeavesNothing,
		},
		'no commit → undo answered false': {
			sourceXml: substationXml,
			moves: [],
			trips: HISTORY_CHECKS.undoAnswered,
		},
	}

	async function act({ testCase, project, source }: SclTest.ActParams<GuardCase>): Promise<void> {
		const checked = expectOneHistoryStep({
			project,
			document: source,
			async operate() {
				for (const move of testCase.moves) await commitMove({ document: source, move })
			},
		})
		await expect(checked).rejects.toMatchObject({
			name: 'AssertionError',
			message: expect.stringContaining(testCase.trips),
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What happens elsewhere meanwhile must not change the document: a cut of this very document, done meanwhile, fails it.
describe('expectHistoryUntouched - fails a document that changed meanwhile', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'F1 cut to B2 meanwhile → the export of the document changed': { sourceXml: substationXml },
	}

	async function act({
		project,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const checked = expectHistoryUntouched({
			project,
			document: source,
			async meanwhile() {
				await commitMove({ document: source, move: F1_TO_B2 })
			},
		})
		await expect(checked).rejects.toMatchObject({
			name: 'AssertionError',
			message: expect.stringContaining(HISTORY_CHECKS.untouchedExport),
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})
