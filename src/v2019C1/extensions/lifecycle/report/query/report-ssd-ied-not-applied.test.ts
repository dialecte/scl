import aBayTemplateWhoseS1GainsPdis1AndRaisesItsScdRevisionXml from './fixtures/a-bay-template-whose-s1-gains-pdis-1-and-raises-its-scd-revision.xml?raw'
import aBayTemplateWhoseS1GainsPdis1AndRequiresAnotherScdXml from './fixtures/a-bay-template-whose-s1-gains-pdis-1-and-requires-another-scd.xml?raw'
import aBayTemplateWhoseS1RequiresItsScdXml from './fixtures/a-bay-template-whose-s1-requires-its-scd.xml?raw'
import aBayTemplateWhoseS1RequiringItsScdGainsPdis1Xml from './fixtures/a-bay-template-whose-s1-requiring-its-scd-gains-pdis-1.xml?raw'
import aBayTemplateWhoseS1RequiringItsScdSwapsPtoc1ForPdis1Xml from './fixtures/a-bay-template-whose-s1-requiring-its-scd-swaps-ptoc-1-for-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWhoseRealS1RequiresTheTemplateScdAndItsOwnXml from './fixtures/a-project-holding-the-bay-template-placed-once-whose-real-s1-requires-the-template-scd-and-its-own.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

type NotAppliedCase = SclTest.BaseXmlTestCase & {
	/** The changes of each `ied-changes-not-applied` warning, by the IED copy it is about. */
	expected: Record<string, string[]>
}

// The project's S1 is a real IED (an ICD source) carrying the template's lineage: the update leaves it as it is and
// lists what the template would have changed in it. S1 requires the template's SCD and, added by the project, its own.
describe('query.lifecycle.report (ssd) - the changes a template update does not apply to a real-IED copy', () => {
	const testCases: SclTest.TestCases<NotAppliedCase> = {
		// the template's S1 gains PDIS 1, its SCD entry unchanged
		'the template S1 gains PDIS 1 → the PDIS 1 listed, never the SCD entry the project added': {
			sourceXml: aBayTemplateWhoseS1RequiringItsScdGainsPdis1Xml,
			targetXml:
				aProjectHoldingTheBayTemplatePlacedOnceWhoseRealS1RequiresTheTemplateScdAndItsOwnXml,
			expected: { 'first-ied': ['LN:carried-pdis'] },
		},
		// the template's SCD the copy requires goes from revision A to B
		'the template S1 gains PDIS 1 and raises the revision of its SCD → both listed, never the own entry':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1AndRaisesItsScdRevisionXml,
				targetXml:
					aProjectHoldingTheBayTemplatePlacedOnceWhoseRealS1RequiresTheTemplateScdAndItsOwnXml,
				expected: { 'first-ied': ['LN:carried-pdis', 'MinRequestedSCDFile:first-template-scd'] },
			},
		// the template drops the PTOC 1 the copy still holds
		'the template S1 swaps PTOC 1 for PDIS 1 → both logical nodes listed, never the own entry': {
			sourceXml: aBayTemplateWhoseS1RequiringItsScdSwapsPtoc1ForPdis1Xml,
			targetXml:
				aProjectHoldingTheBayTemplatePlacedOnceWhoseRealS1RequiresTheTemplateScdAndItsOwnXml,
			expected: { 'first-ied': ['LN:carried-pdis', 'LN:first-ptoc'] },
		},
		// the template requires another SCD in place of its own: without a previous revision the entry it dropped is not
		// told from the project's own, both are the project's, kept and not listed; the new entry is the template's
		'the template S1 gains PDIS 1 and requires another SCD → the PDIS 1 and the new entry listed, neither entry of the copy':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1AndRequiresAnotherScdXml,
				targetXml:
					aProjectHoldingTheBayTemplatePlacedOnceWhoseRealS1RequiresTheTemplateScdAndItsOwnXml,
				expected: { 'first-ied': ['LN:carried-pdis', 'MinRequestedSCDFile:carried-other-scd'] },
			},
		// the template is as placed: the copy differs from it only by the SCD entry the project added
		'the template S1 as placed → no warning, the own entry is the only difference': {
			sourceXml: aBayTemplateWhoseS1RequiresItsScdXml,
			targetXml:
				aProjectHoldingTheBayTemplatePlacedOnceWhoseRealS1RequiresTheTemplateScdAndItsOwnXml,
			expected: {},
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<NotAppliedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'template',
		})
		const notApplied = (report.warnings ?? []).flatMap(function changesNotApplied(warning) {
			if (warning.code !== 'ied-changes-not-applied') return []
			return [
				[
					warning.ied.id,
					warning.changes.map((change) => `${change.tagName}:${change.id}`),
				] as const,
			]
		})
		expect(Object.fromEntries(notApplied)).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
