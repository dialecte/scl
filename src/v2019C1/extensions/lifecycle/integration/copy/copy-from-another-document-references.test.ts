import { applyCopyFrom, ref, reportCopyFrom } from './copy-helpers'
import lineageXml from './fixtures/a-function-and-an-application-with-lineage.xml?raw'
import threeSignalsXml from './fixtures/a-function-to-copy-three-outside-signals.xml?raw'
import signallingXml from './fixtures/an-application-signalling-outside.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-holding-nothing.xml?raw'
import projectSsdXml from './fixtures/another-ssd-of-the-project.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type {
	DecisionMap,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-to-copy-three-outside-signals.xml: F1 (B1) holds PTRC1 whose inputs Block, Interlock and Release name F2's
// CSWI1 (ln2), CSWI2 (ln2b) and CSWI3 (ln2c), and the breaker QA1 whose Terminal names B1's node L1 (n1).
// an-application-signalling-outside.xml: A7 composes F7, whose CSWI7 has the input Block and the output Open on F8's XCBR8
// (ln8); its ROOT role also names B2's EqFunction EQ8 (eq8).
// a-function-and-an-application-with-lineage.xml: F5's behaviour FB5 has the output "pos" on F5's own XCBR5 (l5).
// another-ssd-of-the-project.xml: S9/VL9/B9 (t-b9) holds F0; S9/VL9/B2 holds F2 with CSWI1 (ln2, record t-ln2) only and F8
// with XCBR8 (ln8, record t-ln8). It holds no ln2b, ln2c, n1 nor eq8.
// another-ssd-holding-nothing.xml: S9/VL9/B9 and B8, empty.

const B9 = ref('Bay', 't-b9')
const F1_TO_B9: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: B9 }
const A7_TO_B9: CopyCase = { verb: 'asd', ref: ref('Application', 'a7'), anchor: B9 }
const F5_TO_B9: CopyCase = { verb: 'fsd', ref: ref('Function', 'f5'), anchor: B9 }

const COPIED_F1 = '//default:Bay[@name="B9"]/default:Function[@name="F1"]'
const COPIED_F7 = '//default:Bay[@name="B9"]/default:Function[@name="F7"]'
const COPIED_F5 = '//default:Bay[@name="B9"]/default:Function[@name="F5"]'

// Across documents the references a copy carries out of what it copies are classified against the document it is pasted
// into: one naming an element it holds (same uuid, same kind) is a group kept by default; one naming nothing there is no
// choice, told as dropped — an input or output cleared, a terminal or a function reference deleted.
describe('copy from another document - the references leaving the copy, reported', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		copy: CopyCase
		groups: string[]
		dropped: string[]
	}

	const testCases: SclTest.TestCases<ReportedCase> = {
		'F1 to B9 → Block a group dropped by default; Interlock and Release told cleared, the Terminal told deleted':
			{
				sourceXml: threeSignalsXml,
				targetXml: projectSsdXml,
				copy: F1_TO_B9,
				groups: ['outside-references:source-signal skip: block-input -> t-ln2 cleared'],
				dropped: [
					'source-signal interlock-input cleared',
					'source-signal release-input cleared',
					'terminal-node qa1-terminal deleted',
				],
			},
		'A7 to B9 → Block and Open present groups kept on XCBR8, the role reference to EQ8 told dropped':
			{
				sourceXml: signallingXml,
				targetXml: projectSsdXml,
				copy: A7_TO_B9,
				groups: [
					'outside-references:control-signal accept: f7-open -> t-ln8 cleared',
					'outside-references:source-signal accept: f7-block -> t-ln8 cleared',
				],
				dropped: ['function-reference a7-eq8 deleted'],
			},
		// a behaviour variable names what its own function holds (its path is local): it follows the copy, nothing to tell
		'F5 to B9 → no group, nothing told dropped': {
			sourceXml: lineageXml,
			targetXml: holdingNothingXml,
			copy: F5_TO_B9,
			groups: [],
			dropped: [],
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<ReportedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const told = reportCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy }).then(
			(report) => ({ groups: describeReferenceGroups(report), dropped: describeDropped(report) }),
		)
		await expect(told).resolves.toEqual({ groups: testCase.groups, dropped: testCase.dropped })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply writes a reference naming an element of the target as decided: kept as written (named where the target holds
// it), or reduced when its group is skipped. One naming nothing there is dropped, with no decision to make: an input
// reduced (its link removed, pDO filled, no pLN: nothing names the class it had), a terminal or a function reference not
// written; a decision for such a group is refused, the report lists none.
describe('copy from another document - the references leaving the copy, written as decided', () => {
	type AppliedCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		copy: CopyCase
		decide?: (report: DiffReport) => DecisionMap
		expected?: string
	}

	const testCases: SclTest.TestCases<AppliedCase> = {
		'F1 to B9, no decisions → Block cleared of its link to the target CSWI1, Interlock and Release reduced without pLN, QA1 copied without its Terminal':
			{
				sourceXml: threeSignalsXml,
				targetXml: projectSsdXml,
				copy: F1_TO_B9,
				expectedQueries: [
					`${COPIED_F1}//v2019C1:SourceRef[@input="Block"][@pLN="CSWI"][@pDO="Pos"][not(@source)][not(@sourceLNodeUuid)][not(@sourceDoName)]`,
					`${COPIED_F1}//v2019C1:SourceRef[@input="Interlock"][@pDO="Pos"][not(@pLN)][not(@pDA)][not(@sourceLNodeUuid)][not(@source)][not(@sourceDoName)]`,
					`${COPIED_F1}//v2019C1:SourceRef[@input="Release"][@pDO="Pos"][not(@pLN)][not(@pDA)][not(@sourceLNodeUuid)][not(@source)][not(@sourceDoName)]`,
					`${COPIED_F1}/default:ConductingEquipment[@name="QA1"][not(default:Terminal)]`,
				],
			},
		'F1 to B9, a decision for a source-signal dangling group → DECISION_UNKNOWN, nothing written': {
			sourceXml: threeSignalsXml,
			targetXml: projectSsdXml,
			copy: F1_TO_B9,
			decide: decideGroups({ 'outside-references:source-signal:dangling': 'accept' }),
			expected: 'DECISION_UNKNOWN',
			unexpectedQueries: [COPIED_F1],
		},
		'F1 to B9, a decision for a terminal-node dangling group → DECISION_UNKNOWN, nothing written': {
			sourceXml: threeSignalsXml,
			targetXml: projectSsdXml,
			copy: F1_TO_B9,
			decide: decideGroups({ 'outside-references:terminal-node:dangling': 'accept' }),
			expected: 'DECISION_UNKNOWN',
			unexpectedQueries: [COPIED_F1],
		},
		'F1 to B9, the present source-signal group skipped → Block reduced, pLN CSWI from the target CSWI1':
			{
				sourceXml: threeSignalsXml,
				targetXml: projectSsdXml,
				copy: F1_TO_B9,
				decide: decideGroups({ 'outside-references:source-signal': 'skip' }),
				expectedQueries: [
					`${COPIED_F1}//v2019C1:SourceRef[@input="Block"][@pLN="CSWI"][@pDO="Pos"][not(@sourceLNodeUuid)][not(@source)]`,
				],
			},
		'A7 to B9, no decisions → Block and Open name the target XCBR8, A7 composes the copy of F7 and names no EQ8':
			{
				sourceXml: signallingXml,
				targetXml: projectSsdXml,
				copy: A7_TO_B9,
				expectedQueries: [
					`${COPIED_F7}//v2019C1:SourceRef[@input="Block"][@sourceLNodeUuid="ln8"][@source="S9/VL9/B2/F8/XCBR8.Pos"]`,
					`${COPIED_F7}//v2019C1:ControlRef[@output="Open"][@controlledLNodeUuid="ln8"][@controlled="S9/VL9/B2/F8/XCBR8.Pos"]`,
					'//default:Bay[@name="B9"]//v2019C1:Application[@name="A7"]//v2019C1:FunctionRef[@function="S9/VL9/B9/F7"]',
				],
				unexpectedQueries: [
					'//default:Bay[@name="B9"]//v2019C1:Application[@name="A7"]//v2019C1:FunctionRef[@functionUuid="eq8"]',
				],
			},
		'F5 to B9 → the pos output of the copy names the copied XCBR5': {
			sourceXml: lineageXml,
			targetXml: holdingNothingXml,
			copy: F5_TO_B9,
			expectedQueries: [
				`${COPIED_F5}//v2019C1:OutputVar[@varName="pos"][@lnodeUuid=//default:Bay[@name="B9"]/default:Function[@name="F5"]/default:LNode/@uuid]`,
			],
		},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<AppliedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: testCase.copy,
				decide: testCase.decide,
			}),
		).resolves.toBe(testCase.expected ?? 'committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Each group of references the report lists: id, suggestion, its rows. */
function describeReferenceGroups(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.kind === 'references')
		.map(function describeGroup(group) {
			const rows = (group.references ?? [])
				.map((row) => `${row.holder.id} -> ${row.target.id} ${row.effect}`)
				.sort()
				.join(', ')
			return `${group.id} ${group.suggestedAction}: ${rows}`
		})
		.sort()
}

/** Each reference the report tells dropped with no choice: its family, its holder, what is done to it. */
function describeDropped(report: DiffReport): string[] {
	return (report.warnings ?? [])
		.flatMap((warning) =>
			warning.code === 'copy-reference-dropped'
				? [`${warning.family} ${warning.holder.id} ${warning.effect}`]
				: [],
		)
		.sort()
}

/** The consumer's decision for groups by id: every other group at its suggestion. */
function decideGroups(
	groups: Readonly<Record<string, GroupDecision>>,
): (report: DiffReport) => DecisionMap {
	return function decide() {
		return new Map(Object.entries(groups))
	}
}
