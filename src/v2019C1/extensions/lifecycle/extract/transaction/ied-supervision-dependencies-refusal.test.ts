/// <reference types="vite/client" />

import SelectedIedWithValidAffectedCountersXml from './fixtures/selected-ied-with-valid-affected-counters.xml?raw'
import { EMPTY_TARGET } from './ied-supervision-dependencies-test-steps.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & { targetXml: string }
type AffectedCounter = Scl.Ref<'ReportControl' | 'GSEControl' | 'SampledValueControl'>
type NamedCounter = { counter: AffectedCounter; name: string }
type BrokenCounterTestCase = TestCase & {
	counter: NamedCounter
	/** What the counter holds in the source when extracted; undefined: no `confRev`. */
	value: string | undefined
	/** What the extracted copy holds: raised by 10000, or as the source held it. */
	expectedCopy: string | undefined
	/** The counters the extraction does not raise, each `<tag> <value> <refusal>`. */
	expectedWarnings: string[]
}

const affectedReport: NamedCounter = {
	counter: { tagName: 'ReportControl', id: 'affected-report' } as AffectedCounter,
	name: 'ReportAffected',
}
const affectedGoose: NamedCounter = {
	counter: { tagName: 'GSEControl', id: 'affected-goose' } as AffectedCounter,
	name: 'GooseAffected',
}
const affectedSamples: NamedCounter = {
	counter: { tagName: 'SampledValueControl', id: 'affected-samples' } as AffectedCounter,
	name: 'SamplesAffected',
}

/** The extraction of the IED, its warnings about counters not raised and the counter its copy holds for `named`. */
async function extractIed(params: {
	act: SclTest.ActParams<TestCase>
	named: NamedCounter
}): Promise<{ warnings: string[]; copy: string | undefined }> {
	const { act, named } = params
	const { source, target } = act
	if (!target) throw new Error('target required')
	const outcome = await target.transaction(async function exportIsd(tx) {
		return tx.lifecycle.extract
			.ied({
				sourceQuery: source.query,
				iedRef: { tagName: 'IED', id: 'selected-ied' },
				fileType: 'ISD',
				kind: 'instance',
				inputs: 'none',
				issuer: 'TEST_ISSUER',
				tool: 'TEST',
				who: 'test',
			})
			.then(
				(extracted) => ({ extracted, refused: undefined }),
				(refused: unknown) => ({ extracted: undefined, refused }),
			)
	})
	// an extraction that goes on: nothing refuses it
	expect(outcome.refused).toBeUndefined()
	const result = outcome.extracted
	if (!result) throw new Error('extraction refused')
	const copies = await target.query.findByAttributes({
		tagName: named.counter.tagName,
		attributes: { name: named.name },
	})
	// the vendor's own homonym sits in the IED's Private, before its access points: the control block is the last
	const copied = copies.at(-1)
	if (!copied) throw new Error('the extracted control block is missing')
	const confRev = await target.query.getAttribute(copied, { name: 'confRev', fullObject: true })
	return {
		warnings: result.warnings
			.flatMap((warning) =>
				warning.code === 'conf-rev-not-raised'
					? [`${warning.reference.tagName} ${warning.value} ${warning.refusal}`]
					: [],
			)
			.sort(),
		copy: confRev?.value,
	}
}

/** One affected counter written (or removed) through the store, then the extraction: it is left as it was and told. */
async function extractWithCounter(params: {
	act: SclTest.ActParams<BrokenCounterTestCase>
}): Promise<void> {
	const { act } = params
	const { counter, value, expectedCopy, expectedWarnings } = act.testCase
	await act.source.transaction(async function writeCounter(tx) {
		if (value === undefined)
			await tx.update(counter.counter, { attributes: { confRev: undefined } })
		else await tx.any.update(counter.counter, { attributes: { confRev: value } })
	})
	const { warnings, copy } = await extractIed({ act, named: counter })
	expect(warnings).toEqual(expectedWarnings)
	expect(copy).toBe(expectedCopy)
	// the output gate reads the source after the case: it gets a valid counter back
	await act.source.transaction(async function restoreCounterBeforeOutputGates(tx) {
		await tx.update(counter.counter, { attributes: { confRev: '17' } })
	})
}

// A counter an extraction cannot raise (no unsigned 32-bit number, or 10000 past its limit) is left as the source holds
// it in the copy, and the result warns of it: the extraction is not refused. A valid one is raised once by 10000.
describe('extract IED supervision dependencies: counters at the bound of unsigned 32-bit', () => {
	const fixture = { sourceXml: SelectedIedWithValidAffectedCountersXml, targetXml: EMPTY_TARGET }
	const testCases: SclTest.TestCases<BrokenCounterTestCase> = {
		'affected ReportControl at 4294957295 → raised to 4294967295, the greatest unsigned int, no warning':
			{
				...fixture,
				counter: affectedReport,
				value: '4294957295',
				expectedCopy: '4294967295',
				expectedWarnings: [],
			},
		'affected ReportControl at 4294957296 → left, warned of as overflow, the extraction goes on': {
			...fixture,
			counter: affectedReport,
			value: '4294957296',
			expectedCopy: '4294957296',
			expectedWarnings: ['ReportControl 4294957296 overflow'],
		},
		'affected GSEControl at 4294967295 → left, warned of as overflow': {
			...fixture,
			counter: affectedGoose,
			value: '4294967295',
			expectedCopy: '4294967295',
			expectedWarnings: ['GSEControl 4294967295 overflow'],
		},
		'affected SampledValueControl without confRev → left without one, warned of as invalid': {
			...fixture,
			counter: affectedSamples,
			value: undefined,
			expectedCopy: undefined,
			expectedWarnings: ['SampledValueControl  invalid'],
		},
		'affected ReportControl with a confRev that is no number → left, warned of as invalid': {
			...fixture,
			counter: affectedReport,
			value: 'not-a-number',
			expectedCopy: 'not-a-number',
			expectedWarnings: ['ReportControl not-a-number invalid'],
		},
		'affected GSEControl with a negative confRev → left, warned of as invalid': {
			...fixture,
			counter: affectedGoose,
			value: '-1',
			expectedCopy: '-1',
			expectedWarnings: ['GSEControl -1 invalid'],
		},
		'affected SampledValueControl with a confRev above uint32 → left, warned of as invalid': {
			...fixture,
			counter: affectedSamples,
			value: '4294967296',
			expectedCopy: '4294967296',
			expectedWarnings: ['SampledValueControl 4294967296 invalid'],
		},
	}

	runSclTestCases.withoutExport({
		testCases,
		act: (params) => extractWithCounter({ act: params }),
	})
})
