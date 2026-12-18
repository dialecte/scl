import substationXml from './fixtures/a-substation-to-cut-from.xml?raw'
import applicationsXml from './fixtures/applications-to-cut.xml?raw'
import { commitMove, expectOneHistoryStep, readHistory } from './one-step-helpers'
import { A6_TO_VL2, B1_TO_VL2, F1_TO_B2, F1_TO_B3 } from './one-step-move.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ApplyMoveParams } from '@/v2019C1/extensions/lifecycle/move/move.types'
import type { SclTest } from '@/v2019C1/test'

const NOTHING_TO_UNDO = { canUndo: false, canRedo: false }

// a-substation-to-cut-from.xml: S1/VL1/B1 holds F1 (f1), the node L1 and QA1 (its terminal on L1); S1/VL1/B2 holds F2 and QA2
// (its terminal on L1 too, outside B1); S1/VL2/B3 holds a Function named F1 (f9) and F7.
// applications-to-cut.xml: S1/VL1 holds A6 composing F5 (B1); S1/VL2 holds B1 and B2, empty.

// A cut is one history step: one undo gives back the document from before it, one redo the document from after it.
describe('cut (applyMove) - exactly one history step', () => {
	type CutCase = SclTest.BaseXmlTestCase & { move: ApplyMoveParams }

	const testCases: SclTest.TestCases<CutCase> = {
		// F1 holds its category reference, behaviour and inputs: all follow it
		'F1 to the Bay B2 → one step': { sourceXml: substationXml, move: F1_TO_B2 },
		// QA1's terminal names the node L1 in B1, QA2's names it from outside the Bay
		'B1 to VL2, its terminals naming the node outside → one step': {
			sourceXml: substationXml,
			move: B1_TO_VL2,
		},
		// F5 is composed by A6 alone: it follows the Application
		'A6 to VL2, F5 following → one step': { sourceXml: applicationsXml, move: A6_TO_VL2 },
	}

	async function act({ testCase, project, source }: SclTest.ActParams<CutCase>): Promise<void> {
		await expect(
			expectOneHistoryStep({
				project,
				document: source,
				async operate() {
					await commitMove({ document: source, move: testCase.move })
				},
			}),
		).resolves.toBeUndefined()
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A consumer's cut reviews first: the report is staged in a transaction the caller discards, and must leave no step.
describe('cut after its review (reportMove then applyMove) - the review leaves no step, the cut exactly one', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the move reported is the move cut
		'F1 to B2, reviewed then cut → nothing to undo after the review, one step after the cut': {
			sourceXml: substationXml,
		},
	}

	async function act({
		project,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		await expect(
			expectOneHistoryStep({
				project,
				document: source,
				async operate() {
					const prepared = await source.prepare(async function review(tx) {
						await tx.lifecycle.reportMove(F1_TO_B2)
					})
					await prepared.discard()
					expect(readHistory({ project, document: source })).toEqual(NOTHING_TO_UNDO)
					await commitMove({ document: source, move: F1_TO_B2 })
				},
			}),
		).resolves.toBeUndefined()
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A new edit after an undo ends the redo branch.
describe('cut - an edit after an undo leaves nothing to redo', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// B3 holds a Function named F1: the second cut proposes the name F1_1, the uuid is kept
		'F1 to B2, undone, then F1 to B3 → canRedo false, redo answers false, F1 under B3 and not under B2':
			{
				sourceXml: substationXml,
				expectedQueries: ['//default:Bay[@name="B3"]/default:Function[@uuid="f1"]'],
				unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@uuid="f1"]'],
			},
	}

	async function act({
		project,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		const { documentId } = source
		expect(readHistory({ project, document: source })).toEqual(NOTHING_TO_UNDO)
		await commitMove({ document: source, move: F1_TO_B2 })
		const undone = await project.undo(documentId)
		expect(undone).not.toBe(false)
		expect(readHistory({ project, document: source })).toEqual({ canUndo: false, canRedo: true })
		await commitMove({ document: source, move: F1_TO_B3 })
		expect(readHistory({ project, document: source })).toEqual({ canUndo: true, canRedo: false })
		const redone = await project.redo(documentId)
		expect(redone).toBe(false)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
