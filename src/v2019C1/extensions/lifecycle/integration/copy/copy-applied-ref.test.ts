import { copiedUnderOf, decisionsOf, linesOfTheApplyBeforeCommit } from './copy-applied-ref-helpers'
import { ref } from './copy-helpers'
import fnXml from './fixtures/a-function-to-copy-three-outside-signals.xml?raw'
import appXml from './fixtures/an-application-signalling-outside-with-a-terminal.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { PROJECT_ROOT } from './ied-copy-helpers.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { ApplyResult } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes gcb1 of P2 by in1 and by an input without internal address, reads rcb1 (in3) and
// rcb2 (in4) of P2, and controls P2's GGIO1 by an ExtCtrl holding nothing but that binding. P2 subscribes gcb9 of P9 (in9)
// and gcb8 of P8 (in8), each with an internal address.
// a-function-to-copy-three-outside-signals.xml: F1 (B1) holds PTRC1 whose inputs Block, Interlock and Release name F2's
// CSWI1, CSWI2 and CSWI3, and the breaker QA1 whose Terminal names B1's node L1. B3 holds nothing.
// an-application-signalling-outside-with-a-terminal.xml: A7 composes F7: LNode lnf7's SourceRef Block names F8's XCBR8
// and its ControlRef Open controls it, F7's breaker QA7 has a Terminal on B2's node N8, A7's ROOT role names F7 and B2's
// EQ8, the FunctionRef to EQ8 holding a SignalRole.

const P1: CopyCase = { verb: 'ied', ref: ref('IED', 'p1'), anchor: PROJECT_ROOT }
const P2: CopyCase = { verb: 'ied', ref: ref('IED', 'p2'), anchor: PROJECT_ROOT }
const F1_TO_B3: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 'b3') }
const A7_TO_B3: CopyCase = { verb: 'asd', ref: ref('Application', 'a7'), anchor: ref('Bay', 'b3') }

// After an apply, each holder node of the report says what it became (see `linesOfTheApplyBeforeCommit`, read in the
// apply's own transaction): a node of a group of references (`group`, its primary included) or of the tree (`tree`) names
// the holder the copy wrote for it, bound or reduced, or `none` when the apply wrote nothing for it; never an element the
// apply deleted.
describe('copy - every node of every group carries what the apply wrote for it', () => {
	type AppliedRefCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		decisions: Readonly<Record<string, GroupDecision>>
		expected: string[]
	}

	const testCases: SclTest.TestCases<AppliedRefCase> = {
		// ieds-to-copy: P1's inputs in1, the unaddressed one, in3, in4 and its ExtCtrl, all naming P2
		'IED P1, inputs and output kept -> every input and the output, in their groups and in the IED, carry what was written':
			{
				sourceXml: iedsXml,
				copy: P1,
				decisions: { input: 'accept', output: 'accept' },
				expected: [
					'group ExtCtrl - -> copy bound',
					'group ExtRef - -> copy bound',
					'group ExtRef intAddr=in1 -> copy bound',
					'group ExtRef intAddr=in3 -> copy bound',
					'group ExtRef intAddr=in4 -> copy reduced',
					'tree ExtRef intAddr=in1 -> copy bound',
					'tree ExtRef intAddr=in3 -> copy bound',
					'tree ExtRef intAddr=in4 -> copy reduced',
				],
			},
		// ieds-to-copy: P2's inputs in9 (P9) and in8 (P8), each with an internal address
		'IED P2, inputs dropped -> each input group node carries its placeholder (internal address kept)':
			{
				sourceXml: iedsXml,
				copy: P2,
				decisions: { input: 'skip' },
				expected: [
					'group ExtRef intAddr=in8 -> copy reduced',
					'group ExtRef intAddr=in9 -> copy reduced',
					'tree ExtRef intAddr=in8 -> copy reduced',
					'tree ExtRef intAddr=in9 -> copy reduced',
				],
			},
		// ieds-to-copy: P1's unaddressed input has no internal address to keep as a placeholder
		'IED P1, inputs dropped, output kept -> the input without internal address carries none, the others their placeholder, the output what was written':
			{
				sourceXml: iedsXml,
				copy: P1,
				decisions: { input: 'skip', output: 'accept' },
				expected: [
					'group ExtCtrl - -> copy bound',
					'group ExtRef - -> none',
					'group ExtRef intAddr=in1 -> copy reduced',
					'group ExtRef intAddr=in3 -> copy reduced',
					'group ExtRef intAddr=in4 -> copy reduced',
					'tree ExtRef intAddr=in1 -> copy reduced',
					'tree ExtRef intAddr=in3 -> copy reduced',
					'tree ExtRef intAddr=in4 -> copy reduced',
				],
			},
		// ieds-to-copy: P1's ExtCtrl holds nothing but its binding to P2's GGIO1
		'IED P1, inputs kept, output dropped -> the output holding nothing but its binding carries none':
			{
				sourceXml: iedsXml,
				copy: P1,
				decisions: { input: 'accept', output: 'skip' },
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
		// a-function-to-copy-three-outside-signals: F1's SourceRefs name F2, its QA1 Terminal names B1's L1
		'F1 to B3, references kept -> every SourceRef and the Terminal carry what was written': {
			sourceXml: fnXml,
			copy: F1_TO_B3,
			decisions: { 'source-signal': 'accept', 'terminal-node': 'accept' },
			expected: [
				'group SourceRef input=Block -> copy bound',
				'group SourceRef input=Interlock -> copy bound',
				'group SourceRef input=Release -> copy bound',
				'group Terminal - -> copy bound',
				'tree FunctionCatRef - -> outside the copy',
				'tree SourceRef input=Block -> copy bound',
				'tree SourceRef input=Interlock -> copy bound',
				'tree SourceRef input=Release -> copy bound',
				'tree SourceRef input=Trip -> copy reduced',
				'tree Terminal - -> copy bound',
			],
		},
		// a-function-to-copy-three-outside-signals: dropping deletes QA1's Terminal, reduces each SourceRef
		'F1 to B3, references dropped -> each SourceRef carries its reduced copy, the Terminal the drop deleted carries none':
			{
				sourceXml: fnXml,
				copy: F1_TO_B3,
				decisions: { 'source-signal': 'skip', 'terminal-node': 'skip' },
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
		// an-application-signalling-outside-with-a-terminal: A7's FunctionRef to EQ8 holds a SignalRole
		'A7 to B3, references kept -> every holder of its four groups carries what was written': {
			sourceXml: appXml,
			copy: A7_TO_B3,
			decisions: {
				'function-reference': 'accept',
				'control-signal': 'accept',
				'source-signal': 'accept',
				'terminal-node': 'accept',
			},
			expected: [
				'group ControlRef output=Open -> copy bound',
				'group FunctionRef - -> copy bound',
				'group SourceRef input=Block -> copy bound',
				'group Terminal - -> copy bound',
				'tree ControlRef output=Open -> copy bound',
				'tree FunctionRef - -> copy bound',
				'tree FunctionRef - -> copy bound',
				'tree SignalRole name=Trip -> copy',
				'tree SourceRef input=Block -> copy bound',
				'tree Terminal - -> copy bound',
			],
		},
		// an-application-signalling-outside-with-a-terminal: dropping deletes the FunctionRef to EQ8 with its SignalRole
		'A7 to B3, references dropped -> the SourceRef and ControlRef carry their reduced copy, the FunctionRef, its SignalRole and the Terminal the drop deleted carry none':
			{
				sourceXml: appXml,
				copy: A7_TO_B3,
				decisions: {
					'function-reference': 'skip',
					'control-signal': 'skip',
					'source-signal': 'skip',
					'terminal-node': 'skip',
				},
				expected: [
					'group ControlRef output=Open -> copy reduced',
					'group FunctionRef - -> none',
					'group SourceRef input=Block -> copy reduced',
					'group Terminal - -> none',
					'tree ControlRef output=Open -> copy reduced',
					'tree FunctionRef - -> copy bound',
					'tree FunctionRef - -> none',
					'tree SignalRole name=Trip -> none',
					'tree SourceRef input=Block -> copy reduced',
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
		let lines: string[] = []
		await document.transaction(async function applyTheCopy(tx) {
			const applied: ApplyResult = await tx.lifecycle.apply({
				...target,
				report,
				resolution: { decisions: decisionsOf({ families: testCase.decisions }) },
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
