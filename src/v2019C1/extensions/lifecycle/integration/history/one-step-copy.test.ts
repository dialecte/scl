import { B1_IN_VL1 } from '../copy/bay-copy-helpers.constants'
import { applyCopy, applyCopyFrom, copyTarget, reportCopy } from '../copy/copy-helpers'
import busbarXml from '../copy/fixtures/a-bay-linked-to-a-busbar.xml?raw'
import iedXml from '../copy/fixtures/an-ied-naming-ieds-the-document-lacks.scd.xml?raw'
import { decideFamilies, iedCopyOf } from '../copy/ied-copy-helpers'
import functionXml from './fixtures/a-function-to-paste.xml?raw'
import targetXml from './fixtures/a-target-holding-a-function.xml?raw'
import applicationXml from './fixtures/an-application-to-paste.xml?raw'
import {
	A7_TO_B3,
	COPIED_BLOCK,
	COPIED_QA1,
	F1_TO_B3,
	F1_TO_B9_OF_THE_TARGET,
} from './one-step-copy.constants'
import { expectHistoryUntouched, expectOneHistoryStep } from './one-step-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from '../copy/copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-to-paste.xml: S1/VL1/B1 holds F1 (f1), whose references leave it in the families source-signal and terminal-node;
// B3 holds nothing. an-application-to-paste.xml: B1 holds A7 composing F7, leaving the families source-signal, control-signal
// and function-reference. an-ied-naming-ieds-the-document-lacks.scd.xml: P1 holds inputs naming IEDs the document lacks (family
// input). a-target-holding-a-function.xml: S9/VL9/B9 empty, B8 holding F9.

type PasteCase = SclTest.BaseXmlTestCase & {
	copy: CopyCase
	families: Readonly<Record<string, 'accept' | 'skip'>>
}

/** One paste, committed as the families say, checked to be one history step. */
async function expectPasteOneStep(params: SclTest.ActParams<PasteCase>): Promise<void> {
	const { testCase, project, source } = params
	const checked = expectOneHistoryStep({
		project,
		document: source,
		async operate() {
			const pasted = await applyCopy({
				document: source,
				copy: testCase.copy,
				decide: decideFamilies(testCase.families),
			})
			expect(pasted).toBe('committed')
		},
	})
	await expect(checked).resolves.toBeUndefined()
}

// A function's paste is one history step, kept or dropped; Keep and Drop write different documents (the queries), so a Drop
// row that left the references as Keep does fails.
describe('paste of a function (apply, scenario copy) - one history step, references kept or dropped', () => {
	const testCases: SclTest.TestCases<PasteCase> = {
		"F1 to B3, source-signal and terminal-node kept → one step, Block names F2's CSWI1 and QA1's Terminal names L1":
			{
				sourceXml: functionXml,
				copy: F1_TO_B3,
				families: { 'source-signal': 'accept', 'terminal-node': 'accept' },
				expectedQueries: [
					`${COPIED_BLOCK}[@source="S1/VL1/B2/F2/CSWI1.Pos"][@sourceLNodeUuid="ln2"]`,
					`${COPIED_QA1}/default:Terminal[@connectivityNode="S1/VL1/B1/L1"][@cNodeUuid="n1"]`,
				],
			},
		'F1 to B3, source-signal and terminal-node dropped → one step, Block link cleared and QA1 without Terminal':
			{
				sourceXml: functionXml,
				copy: F1_TO_B3,
				families: { 'source-signal': 'skip', 'terminal-node': 'skip' },
				expectedQueries: [
					`${COPIED_BLOCK}[@pLN="CSWI"][@pDO="Pos"][not(@source)][not(@sourceLNodeUuid)]`,
					`${COPIED_QA1}[not(default:Terminal)]`,
				],
			},
	}

	async function act(params: SclTest.ActParams<PasteCase>): Promise<SclTest.ActResult> {
		await expectPasteOneStep(params)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// An Application's and an IED's paste are one history step, kept or dropped.
describe('paste of an Application and of an IED (apply, scenario copy) - one history step, references kept or dropped', () => {
	const testCases: SclTest.TestCases<PasteCase> = {
		// A7's ROOT role also names a breaker's EqFunction outside
		'A7 to B3, source-signal, control-signal and function-reference kept → one step': {
			sourceXml: applicationXml,
			copy: A7_TO_B3,
			families: {
				'source-signal': 'accept',
				'control-signal': 'accept',
				'function-reference': 'accept',
			},
		},
		'A7 to B3, source-signal, control-signal and function-reference dropped → one step': {
			sourceXml: applicationXml,
			copy: A7_TO_B3,
			families: {
				'source-signal': 'skip',
				'control-signal': 'skip',
				'function-reference': 'skip',
			},
		},
		// P1's inputs name IEDs the document lacks
		'P1 beside itself, input kept → one step': {
			sourceXml: iedXml,
			copy: iedCopyOf('p1'),
			families: { input: 'accept' },
		},
		'P1 beside itself, input dropped → one step': {
			sourceXml: iedXml,
			copy: iedCopyOf('p1'),
			families: { input: 'skip' },
		},
	}

	async function act(params: SclTest.ActParams<PasteCase>): Promise<void> {
		await expectPasteOneStep(params)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The documented consumer path: prepare the apply, then commit it.
describe('paste through prepare and commit - exactly one history step', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'fsd F1 to B3, prepared then committed → one step': { sourceXml: functionXml },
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
					const report = await reportCopy({ document: source, copy: F1_TO_B3 })
					const prepared = await source.prepare(async function paste(tx) {
						await tx.lifecycle.apply({
							...copyTarget({ sourceQuery: source.query, copy: F1_TO_B3 }),
							report,
						})
					})
					await prepared.commit()
				},
			}),
		).resolves.toBeUndefined()
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A paste read from another document is one step of the target; the source's document and history are not touched.
describe('paste from another document - exactly one step of the target, the source untouched', () => {
	type FromCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<FromCase> = {
		'F1 into the empty B9 of the target → one step of the target, none of the source': {
			sourceXml: functionXml,
			targetXml,
		},
	}

	async function act({ project, source, target }: SclTest.ActParams<FromCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const checked = expectHistoryUntouched({
			project,
			document: source,
			async meanwhile() {
				await expectOneHistoryStep({
					project,
					document: target,
					async operate() {
						const pasted = await applyCopyFrom({
							target,
							sourceQuery: source.query,
							copy: F1_TO_B9_OF_THE_TARGET,
						})
						expect(pasted).toBe('committed')
					},
				})
			},
		})
		await expect(checked).resolves.toBeUndefined()
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A Bay's paste is one history step, its outside terminals kept or dropped; Keep and Drop write different documents.
describe('paste of a Bay (apply, scenario copy) - one history step, terminals kept or dropped', () => {
	const testCases: SclTest.TestCases<PasteCase> = {
		// B1's t2, t-tw and np name W1 of B0
		'B1 beside itself, terminal-node kept → one step, the copy of QA1 names W1': {
			sourceXml: busbarXml,
			copy: B1_IN_VL1,
			families: { 'terminal-node': 'accept' },
			expectedQueries: [
				'//default:Bay[@name="B1_1"]//default:Terminal[@name="T2"][@connectivityNode="S1/VL1/B0/W1"][@cNodeUuid="n9"]',
			],
		},
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 beside itself, terminal-node dropped → one step, no copy naming W1': {
			sourceXml: busbarXml,
			copy: B1_IN_VL1,
			families: { 'terminal-node': 'skip' },
			// the equipment stays; Keep and Drop write different documents
			expectedQueries: [
				'//default:Bay[@name="B1_1"]/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T1"]',
				'//default:Bay[@name="B1_1"]/default:ConductingEquipment[@name="QA1"][not(default:Terminal[@name="T2"])]',
			],
			unexpectedQueries: ['//default:Bay[@name="B1_1"]//*[@cNodeUuid="n9"]'],
		},
	}

	async function act(params: SclTest.ActParams<PasteCase>): Promise<SclTest.ActResult> {
		await expectPasteOneStep(params)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
