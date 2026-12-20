import { copiedUnderOf, decisionsOf, linesOfTheApplyBeforeCommit } from './copy-applied-ref-helpers'
import { ref } from './copy-helpers'
import fnXml from './fixtures/a-function-to-copy-three-outside-signals.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { PROJECT_ROOT } from './ied-copy-helpers.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { ApplyResult } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes gcb1 of P2 by in1 and by an input without internal address, reads rcb1 (in3) and
// rcb2 (in4) of P2, and controls P2's GGIO1 by an ExtCtrl holding nothing but that binding. P2 subscribes gcb9 of P9 (in9)
// and gcb8 of P8 (in8), each with an internal address.
// a-function-to-copy-three-outside-signals.xml: F1 (B1) holds PTRC1 whose inputs Block, Interlock and Release name F2's
// CSWI1, CSWI2 and CSWI3, and the breaker QA1 whose Terminal names B1's node L1. B3 holds nothing.

const P1: CopyCase = { verb: 'ied', ref: ref('IED', 'p1'), anchor: PROJECT_ROOT }
const F1_TO_B3: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 'b3') }

// After an apply, each holder node of the report says what it became (see `linesOfTheApplyBeforeCommit`, read in the
// apply's own transaction): a node of a group of references (`group`, its primary included) or of the tree (`tree`) names
// the holder the copy wrote for it, bound or reduced, or `none` when the apply wrote nothing for it; never an element the
// apply deleted.
describe('copy - a report applied again after a discarded preview carries only what the second apply wrote', () => {
	type AppliedRefCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		decisions: DecisionMap
		/** The decisions of the preview applied first, in a run that is discarded. */
		previewed: DecisionMap
		expected: string[]
	}

	const testCases: SclTest.TestCases<AppliedRefCase> = {
		// ieds-to-copy: P1's ExtCtrl holds nothing but its binding to P2's GGIO1
		'IED P1, previewed with everything kept, then applied with the output dropped -> the output carries none':
			{
				sourceXml: iedsXml,
				copy: P1,
				previewed: decisionsOf({ families: { input: 'accept', output: 'accept' } }),
				decisions: decisionsOf({ families: { input: 'accept', output: 'skip' } }),
				expected: [
					'group ExtCtrl - -> none',
					'group ExtRef - -> copy bound',
					'group ExtRef intAddr=in1 -> copy bound',
					'group ExtRef intAddr=in3 -> copy bound',
					'group ExtRef intAddr=in4 -> copy reduced',
					'tree ExtRef intAddr=in1 -> copy bound',
					'tree ExtRef intAddr=in3 -> copy bound',
					'tree ExtRef intAddr=in4 -> copy reduced',
				],
			},
		// a-function-to-copy-three-outside-signals: QA1's Terminal names B1's L1, deleted when dropped
		'F1 to B3, previewed kept, then applied dropped -> the Terminal carries none after the second apply':
			{
				sourceXml: fnXml,
				copy: F1_TO_B3,
				previewed: decisionsOf({
					families: { 'source-signal': 'accept', 'terminal-node': 'accept' },
				}),
				decisions: decisionsOf({ families: { 'source-signal': 'skip', 'terminal-node': 'skip' } }),
				expected: [
					'group SourceRef input=Block -> copy reduced',
					'group SourceRef input=Interlock -> copy reduced',
					'group SourceRef input=Release -> copy reduced',
					'group Terminal - -> none',
					'tree FunctionCatRef - -> outside the copy',
					'tree SourceRef input=Block -> copy reduced',
					'tree SourceRef input=Interlock -> copy reduced',
					'tree SourceRef input=Release -> copy reduced',
					'tree SourceRef input=Trip -> copy reduced',
					'tree Terminal - -> none',
				],
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<AppliedRefCase>): Promise<void> {
		const document = source
		const target = {
			...testCase.copy,
			sourceQuery: source.query,
			scenario: 'copy',
		} as LifecycleTarget
		const report = await document.query.lifecycle.report(target)
		const preview = await document.prepare(async function previewTheCopy(tx) {
			await tx.lifecycle.apply({ ...target, report, resolution: { decisions: testCase.previewed } })
		})
		preview.discard()
		let lines: string[] = []
		await document.transaction(async function applyTheCopy(tx) {
			// dialecte-allow act-repeats-call: the behaviour is a second apply of one report after a discarded preview of it
			const applied: ApplyResult = await tx.lifecycle.apply({
				...target,
				report,
				resolution: { decisions: testCase.decisions },
			})
			lines = await linesOfTheApplyBeforeCommit({
				applyTx: tx,
				sourceQuery: source.query,
				report,
				copiedUnder: copiedUnderOf({ applied, anchor: testCase.copy.anchor }),
			})
		})

		expect(lines).toEqual([...testCase.expected].sort())
	}

	runSclTestCases.withoutExport({ testCases, act })
})
