import { copiedUnderOf, decisionsOf, linesOfTheApplyBeforeCommit } from './copy-applied-ref-helpers'
import { ref } from './copy-helpers'
import fnXml from './fixtures/a-function-to-copy-three-outside-signals.xml?raw'
import appXml from './fixtures/an-application-signalling-outside-with-a-terminal.xml?raw'
import anotherXml from './fixtures/another-scd-of-the-project.xml?raw'
import nothingXml from './fixtures/another-ssd-holding-nothing.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'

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
// another-ssd-holding-nothing.xml: S9/VL9/B9 and B8, empty.
// another-scd-of-the-project.xml (root `target`): N1 (the source's, by uuid), P9 (the source's P9 by uuid, its gcb9 listing
// nobody) and P3; no P8, no P2.

const F1_TO_B9: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 't-b9') }
const A7_TO_B9: CopyCase = {
	verb: 'asd',
	ref: ref('Application', 'a7'),
	anchor: ref('Bay', 't-b9'),
}
const P2_TO_TARGET: CopyCase = { verb: 'ied', ref: ref('IED', 'p2'), anchor: ref('SCL', 'target') }

// After an apply, each holder node of the report says what it became (see `linesOfTheApplyBeforeCommit`, read in the
// apply's own transaction): a node of a group of references (`group`, its primary included) or of the tree (`tree`) names
// the holder the copy wrote for it, bound or reduced, or `none` when the apply wrote nothing for it; never an element the
// apply deleted.
describe('copy into another document - every node of every group carries what the apply wrote for it', () => {
	type AppliedRefCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		decisions: Readonly<Record<string, GroupDecision>>
		expected: string[]
	}

	const testCases: SclTest.TestCases<AppliedRefCase> = {
		// a-function-to-copy-three-outside-signals: nothing F1 names is in the other document, B1's L1 included
		'F1 into another document holding nothing it names -> the Terminal it deletes (no group) carries none':
			{
				sourceXml: fnXml,
				targetXml: nothingXml,
				copy: F1_TO_B9,
				decisions: {},
				expected: [
					'tree FunctionCatRef - -> copy bound',
					'tree SourceRef input=Block -> copy reduced',
					'tree SourceRef input=Interlock -> copy reduced',
					'tree SourceRef input=Release -> copy reduced',
					'tree SourceRef input=Trip -> copy reduced',
					'tree Terminal - -> none',
				],
			},
		// an-application-signalling-outside-with-a-terminal: neither F8, N8 nor EQ8 is in the other document
		'A7 into another document holding nothing it names -> the FunctionRef to EQ8 and its SignalRole, deleted, carry none':
			{
				sourceXml: appXml,
				targetXml: nothingXml,
				copy: A7_TO_B9,
				decisions: {},
				expected: [
					'tree ControlRef output=Open -> copy reduced',
					'tree FunctionRef - -> copy bound',
					'tree FunctionRef - -> none',
					'tree SignalRole name=Trip -> none',
					'tree SourceRef input=Block -> copy reduced',
					'tree Terminal - -> none',
				],
			},
		// ieds-to-copy: P2's in9 names P9 (in the other document), in8 names P8 (not there)
		'IED P2 copied into another document holding P9, not P8, inputs dropped -> in9 (a row) and in8 (no row, P8 absent) carry their placeholder in the copy':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				copy: P2_TO_TARGET,
				decisions: { input: 'skip' },
				expected: [
					'group ExtRef intAddr=in9 -> copy reduced',
					'tree ExtRef intAddr=in8 -> copy reduced',
					'tree ExtRef intAddr=in9 -> copy reduced',
				],
			},
	}

	async function act({
		source,
		target: other,
		testCase,
	}: SclTest.ActParams<AppliedRefCase>): Promise<void> {
		if (!other) throw new Error('target required')
		const document = other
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
