/// <reference types="vite/client" />

import AffectedGooseAtBoundXml from './fixtures/selected-ied-with-affected-goose-at-the-bound.xml?raw'
import AffectedReportAt4294957295Xml from './fixtures/selected-ied-with-affected-report-at-4294957295.xml?raw'
import AffectedReportAt4294957296Xml from './fixtures/selected-ied-with-affected-report-at-4294957296.xml?raw'
import AffectedSamplesWithoutConfRevXml from './fixtures/selected-ied-with-affected-samples-without-conf-rev.xml?raw'
import { EMPTY_TARGET } from './ied-supervision-dependencies-test-steps.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & { targetXml: string }
type AffectedCounter = Scl.Ref<'ReportControl' | 'GSEControl' | 'SampledValueControl'>
type NamedCounter = { counter: AffectedCounter; name: string }
type CounterTestCase = TestCase & {
	counter: NamedCounter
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
	act: SclTest.ActParams<CounterTestCase>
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

/** The extraction of the IED: the counter its copy holds and the counters it does not raise, as the case expects. */
async function extractAndCompare(params: {
	act: SclTest.ActParams<CounterTestCase>
}): Promise<void> {
	const { act } = params
	const { counter, expectedCopy, expectedWarnings } = act.testCase
	const { warnings, copy } = await extractIed({ act, named: counter })
	expect(warnings).toEqual(expectedWarnings)
	expect(copy).toBe(expectedCopy)
}

// A counter an extraction cannot raise (10000 past the limit of unsigned 32-bit) is left as the source holds it in the
// copy, and the result warns of it: the extraction is not refused. A valid one is raised once by 10000, and one the
// control states none (`confRev` is optional on a GOOSE or sampled value control) has nothing to raise: no warning.
// A value that is no unsigned int is not read from a document: the pure table of `raiseRevision` holds it.
describe('extract IED supervision dependencies: counters at the bound of unsigned 32-bit', () => {
	const testCases: SclTest.TestCases<CounterTestCase> = {
		'affected ReportControl at 4294957295 → raised to 4294967295, the greatest unsigned int, no warning':
			{
				sourceXml: AffectedReportAt4294957295Xml,
				targetXml: EMPTY_TARGET,
				counter: affectedReport,
				expectedCopy: '4294967295',
				expectedWarnings: [],
			},
		'affected ReportControl at 4294957296 → left, warned of as overflow, the extraction goes on': {
			sourceXml: AffectedReportAt4294957296Xml,
			targetXml: EMPTY_TARGET,
			counter: affectedReport,
			expectedCopy: '4294957296',
			expectedWarnings: ['ReportControl 4294957296 overflow'],
		},
		'affected GSEControl at 4294967295 → left, warned of as overflow': {
			sourceXml: AffectedGooseAtBoundXml,
			targetXml: EMPTY_TARGET,
			counter: affectedGoose,
			expectedCopy: '4294967295',
			expectedWarnings: ['GSEControl 4294967295 overflow'],
		},
		'affected SampledValueControl without confRev → left without one, nothing to raise, no warning':
			{
				sourceXml: AffectedSamplesWithoutConfRevXml,
				targetXml: EMPTY_TARGET,
				counter: affectedSamples,
				expectedCopy: undefined,
				expectedWarnings: [],
			},
	}

	runSclTestCases.withoutExport({
		testCases,
		act: (params) => extractAndCompare({ act: params }),
	})
})
