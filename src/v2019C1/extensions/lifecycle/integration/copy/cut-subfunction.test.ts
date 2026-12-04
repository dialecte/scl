import { ref } from './copy-helpers'
import subFunctionXml from './fixtures/a-subfunction-to-copy.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// a-subfunction-to-copy.xml: S1/VL1/B1 holds F1 holding SF1 (sf1); B2 holds F2 (f2) and F5.

type CutCase = SclTest.BaseXmlTestCase & {
	moved: Scl.Ref<Scl.ElementsOf>
	parent: Scl.Ref<Scl.ElementsOf>
	/** The keys the report lists (or core throws) and the keys the apply refuses with: the definition's parent rule. */
	refused: string[]
}

// A cut moves what the definition admits under the parent and promotes or demotes nothing: a SubFunction goes under a
// Function or a SubFunction, never under a Bay; a Function goes under a level, never under a Function. The refusal is
// listed by the report and raised by the apply, whatever the tag (the one rule: the definition's parents).
describe('cut of a SubFunction - never promoted', () => {
	const testCases: SclTest.TestCases<CutCase> = {
		'SF1 under F2 → moved, no refusal': {
			sourceXml: subFunctionXml,
			moved: ref('SubFunction', 'sf1'),
			parent: ref('Function', 'f2'),
			refused: [],
			expectedQueries: ['//default:Function[@uuid="f2"]/default:SubFunction[@uuid="sf1"]'],
			unexpectedQueries: ['//default:Function[@uuid="f1"]/default:SubFunction[@uuid="sf1"]'],
		},
		'SF1 under Bay B2 → INVALID_PARENT_CHILD, nothing moved': {
			sourceXml: subFunctionXml,
			moved: ref('SubFunction', 'sf1'),
			parent: ref('Bay', 'b2'),
			refused: ['INVALID_PARENT_CHILD'],
			expectedQueries: ['//default:Function[@uuid="f1"]/default:SubFunction[@uuid="sf1"]'],
			unexpectedQueries: ['//default:Bay[@name="B2"]/*[@uuid="sf1"]'],
		},
		'F5 under F2 → INVALID_PARENT_CHILD, nothing moved (no demotion to a SubFunction)': {
			sourceXml: subFunctionXml,
			moved: ref('Function', 'f5'),
			parent: ref('Function', 'f2'),
			refused: ['INVALID_PARENT_CHILD'],
			expectedQueries: ['//default:Bay[@name="B2"]/default:Function[@uuid="f5"]'],
			unexpectedQueries: ['//default:Function[@uuid="f2"]/*[@uuid="f5"]'],
		},
		'F5 under Bay B3 → moved, no refusal': {
			sourceXml: subFunctionXml,
			moved: ref('Function', 'f5'),
			parent: ref('Bay', 'b3'),
			refused: [],
			expectedQueries: ['//default:Bay[@name="B3"]/default:Function[@uuid="f5"]'],
			unexpectedQueries: ['//default:Bay[@name="B2"]/*[@uuid="f5"]'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<CutCase>): Promise<SclTest.ActResult> {
		const move = { ref: testCase.moved, parent: testCase.parent }
		// the cut as a consumer runs it: the move reported (in a transaction discarded), then written and committed
		let reported: string[] = []
		await source
			.prepare(async function reportTheMove(tx) {
				reported = await tx.lifecycle.reportMove(move).then(
					(report) => report.refusals.map((refusal) => refusal.key),
					(error: unknown) => [toDialecteError(error)?.key ?? String(error)],
				)
			})
			.then(
				(prepared) => prepared.discard(),
				() => undefined,
			)
		const applied = await source
			.transaction(async function applyTheMove(tx) {
				await tx.lifecycle.applyMove(move)
			})
			.then(
				() => [],
				(error: unknown) => [toDialecteError(error)?.key ?? String(error)],
			)
		expect({ reported, applied }).toEqual({ reported: testCase.refused, applied: testCase.refused })
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
