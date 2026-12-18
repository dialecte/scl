import { applyCopyFrom, ref, reportCopyFrom } from './copy-helpers'
import signallingXml from './fixtures/an-application-signalling-outside.xml?raw'
import projectSsdXml from './fixtures/another-ssd-of-the-project.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// an-application-signalling-outside.xml: A8 composes F7 (f7) and F9; F9's input Ready names F7's CSWI7. Across documents
// a function left out is nowhere in the target: what the copy names of it would name nothing, so a copy from another
// document leaves out none of the functions it composes.

const A8_TO_B9: CopyCase = {
	verb: 'asd',
	ref: ref('Application', 'a8'),
	anchor: ref('Bay', 't-b9'),
}

/** The consumer leaves F7 out: the group placing it skipped (a first placement's group is keyed by its source element). */
const F7_LEFT_OUT: DecisionMap = new Map([['Function:f7', 'skip']])

/** The refusal of a decision leaving F7 out. */
const LEAVE_OUT_REFUSED = {
	key: 'OPTION_NOT_AVAILABLE',
	meta: { option: 'leave-out', value: 'Function', sourceId: 'f7', reason: 'copy-not-offered' },
}

type LeftOutCase = SclTest.BaseXmlTestCase & { targetXml: string }

// The report refuses the decision when it is given the decisions.
describe('copy from another document - a composed function left out, refused by the report', () => {
	const testCases: SclTest.TestCases<LeftOutCase> = {
		'A8 to B9, F7 left out → the report refuses OPTION_NOT_AVAILABLE { leave-out, Function, f7 }': {
			sourceXml: signallingXml,
			targetXml: projectSsdXml,
		},
	}

	async function act({ source, target }: SclTest.ActParams<LeftOutCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const reported = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: A8_TO_B9,
			resolution: { decisions: F7_LEFT_OUT },
		}).then(() => 'reported', refusalOf)
		await expect(reported).resolves.toEqual(LEAVE_OUT_REFUSED)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply refuses it as well, before anything is written.
describe('copy from another document - a composed function left out, refused by the apply', () => {
	const testCases: SclTest.TestCases<LeftOutCase> = {
		'A8 to B9, F7 left out → the apply refuses OPTION_NOT_AVAILABLE, nothing written': {
			sourceXml: signallingXml,
			targetXml: projectSsdXml,
			unexpectedQueries: ['//default:Bay[@name="B9"]/default:Function[@name="F9"]'],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<LeftOutCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const applied = applyCopyFrom({
			target,
			sourceQuery: source.query,
			copy: A8_TO_B9,
			decide: () => F7_LEFT_OUT,
		})
		await expect(applied).resolves.toBe('OPTION_NOT_AVAILABLE')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The key and the meta of the refusal an error is. */
function refusalOf(error: unknown): { key: string; meta: unknown } {
	const refusal = toDialecteError(error)
	return { key: refusal?.key ?? String(error), meta: refusal?.meta }
}
