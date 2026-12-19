import { describeKeptReferenceGroups } from './bay-copy-helpers'
import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, reportCopy } from './copy-helpers'
import busbarXml from './fixtures/a-bay-linked-to-a-busbar.xml?raw'
import signallingXml from './fixtures/a-bay-signalling-outside.xml?raw'
import { decideFamilies } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-linked-to-a-busbar.xml: B1's t2, t-tw and np name W1 of B0 (n9). a-bay-signalling-outside.xml: B1's EQ1 and F7 hold
// a Block input, F7 an Open output, all naming ln8 of F8 in B2.

const COPY = '//default:Bay[@name="B1_1"]'

type ReportedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase; expected: string[] }

type AppliedCase = SclTest.BaseXmlTestCase & {
	copy: SsdCopyCase
	decide?: (report: DiffReport) => DecisionMap
}

/** Report then apply the copy as the case decides, committed. */
async function actApplied({
	testCase,
	source,
}: SclTest.ActParams<AppliedCase>): Promise<SclTest.ActResult> {
	await expect(
		applyCopy({ document: source, copy: testCase.copy, decide: testCase.decide }),
	).resolves.toBe('committed')
	return { assertOn: 'source' }
}

/** The groups of references the report lists. */
async function actReported({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
	const listed = reportCopy({ document: source, copy: testCase.copy }).then(
		describeKeptReferenceGroups,
	)
	await expect(listed).resolves.toEqual(testCase.expected)
}

// The terminals and neutral points of the Bay naming a node outside it are one family, listed with their rows.
describe('bay copy - the terminals naming a node outside the Bay, reported', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		// t2 (QA1), t-tw (TW1) and np (TW1) name W1
		'B1 beside itself → one terminal-node group, accepted, the three holders naming W1': {
			sourceXml: busbarXml,
			copy: B1_IN_VL1,
			expected: [
				'outside-references:terminal-node accept: np -> w1 deleted, t-tw -> w1 deleted, t2 -> w1 deleted',
			],
		},
	}

	runSclTestCases.withoutExport({ testCases, act: actReported })
})

// Keep by default: the copy joins the same node, in the same VoltageLevel and in another; Drop writes none of them, the
// equipment stays.
describe('bay copy - the terminals naming a node outside the Bay, written', () => {
	const testCases: SclTest.TestCases<AppliedCase> = {
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 beside itself → the copies of t2, t-tw and np still name W1': {
			sourceXml: busbarXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${COPY}/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T2"][@connectivityNode="S1/VL1/B0/W1"][@bayName="B0"][@cNodeUuid="n9"]`,
				`${COPY}//default:TransformerWinding[@name="TW1"]/default:Terminal[@cNodeUuid="n9"][@connectivityNode="S1/VL1/B0/W1"]`,
				`${COPY}//default:TransformerWinding[@name="TW1"]/default:NeutralPoint[@cNodeUuid="n9"][@connectivityNode="S1/VL1/B0/W1"]`,
			],
		},
		// the copy under VL2 reaches W1 of VL1: kept across VoltageLevels
		'B1 to VL2 → the copy under VL2 names W1 of VL1': {
			sourceXml: busbarXml,
			copy: { verb: 'ssd', ref: B1_IN_VL1.ref, anchor: { tagName: 'VoltageLevel', id: 'vl2' } },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T2"][@connectivityNode="S1/VL1/B0/W1"][@voltageLevelName="VL1"][@cNodeUuid="n9"]',
			],
		},
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 beside itself, terminal-node dropped → no holder naming W1 in the copy; QA1, TW1 and the inner t1 stay':
			{
				sourceXml: busbarXml,
				copy: B1_IN_VL1,
				decide: decideFamilies({ 'terminal-node': 'skip' }),
				expectedQueries: [
					`${COPY}/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T1"][@connectivityNode="S1/VL1/B1_1/L1"]`,
					`${COPY}/default:PowerTransformer[@name="TR1"]/default:TransformerWinding[@name="TW1"]`,
				],
				unexpectedQueries: [
					`${COPY}//*[@cNodeUuid="n9"]`,
					`${COPY}/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T2"]`,
				],
			},
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 beside itself, terminal-node dropped → the originals keep their holders on W1': {
			sourceXml: busbarXml,
			copy: B1_IN_VL1,
			decide: decideFamilies({ 'terminal-node': 'skip' }),
			expectedQueries: [
				'//default:Bay[@name="B1"]//default:Terminal[@name="T2"][@cNodeUuid="n9"]',
				'//default:Bay[@name="B1"]//default:NeutralPoint[@cNodeUuid="n9"]',
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actApplied })
})

// What the Bay signals outside it is Drop by default: the report suggests skipping each family.
describe('bay copy - the dataflow leaving the Bay, reported', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		// F7's and EQ1's Block, F7's Open name ln8
		'B1 beside itself → source-signal and control-signal groups skipped by default, their rows listed':
			{
				sourceXml: signallingXml,
				copy: B1_IN_VL1,
				expected: [
					'outside-references:control-signal skip: f7-open -> ln8 cleared',
					'outside-references:source-signal skip: eq1-block -> ln8 cleared, f7-block -> ln8 cleared',
				],
			},
	}

	runSclTestCases.withoutExport({ testCases, act: actReported })
})

// The apply without decisions writes what the report suggests: Drop; the consumer keeps the links by accepting the groups.
describe('bay copy - the dataflow leaving the Bay, written', () => {
	const testCases: SclTest.TestCases<AppliedCase> = {
		// B1's EQ1 and F7 hold a Block input and F7 an Open output, all naming ln8 of B2
		'B1 beside itself, no decisions → the copies of Block and Open hold no link to ln8; the originals untouched':
			{
				sourceXml: signallingXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${COPY}/default:Function[@name="F7"]//v2019C1:SourceRef[@input="Block"][@pLN="XCBR"][@pDO="Pos"][not(@source)][not(@sourceLNodeUuid)]`,
					`${COPY}/default:Function[@name="F7"]//v2019C1:ControlRef[@output="Open"][@pLN="XCBR"][@pDO="Pos"][not(@controlled)][not(@controlledLNodeUuid)]`,
					`${COPY}/default:ConductingEquipment[@name="QA1"]/default:EqFunction[@name="EQ1"]//v2019C1:SourceRef[@input="Block"][@pLN="XCBR"][@pDO="Pos"][not(@source)][not(@sourceLNodeUuid)]`,
					'//default:Bay[@name="B1"]/default:Function[@name="F7"]//v2019C1:SourceRef[@sourceLNodeUuid="ln8"]',
					'//default:Bay[@name="B1"]//v2019C1:ControlRef[@controlledLNodeUuid="ln8"]',
				],
			},
		// B1's EQ1 and F7 hold a Block input and F7 an Open output, all naming ln8 of B2
		'B1 beside itself, both families accepted → the copies still name ln8': {
			sourceXml: signallingXml,
			copy: B1_IN_VL1,
			decide: decideFamilies({ 'source-signal': 'accept', 'control-signal': 'accept' }),
			expectedQueries: [
				`${COPY}/default:Function[@name="F7"]//v2019C1:SourceRef[@input="Block"][@sourceLNodeUuid="ln8"]`,
				`${COPY}/default:ConductingEquipment[@name="QA1"]//v2019C1:SourceRef[@sourceLNodeUuid="ln8"]`,
				`${COPY}/default:Function[@name="F7"]//v2019C1:ControlRef[@controlledLNodeUuid="ln8"]`,
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actApplied })
})
