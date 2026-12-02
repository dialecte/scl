import aBayTemplateWhoseS1GainsPdis1Xml from './fixtures/a-bay-template-whose-s1-gains-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceXml from './fixtures/a-project-holding-the-bay-template-placed-once.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { SclTest } from '@/v2019C1/test'

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

type FileTypeCase = SclTest.BaseXmlTestCase & {
	sourceFileName: string
	expected: { fileType: SclFileType | undefined; iedInstances: string[] }
}

// A substation template is placed from an SSD or an SCD: the IED copies of an instance are updated from either, the
// specification of an ISD is never read for them.
describe('query.lifecycle.report (ssd) - an update cascades to the IED copies whatever file the template comes from', () => {
	const testCases: SclTest.TestCases<FileTypeCase> = {
		// the same template and instance: only the extension of the template's file differs
		'.ssd source → the copy of the instance is updated': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedOnceXml,
			sourceFileName: 'Q01.ssd',
			expected: { fileType: 'SSD', iedInstances: ['first-ied'] },
		},
		// an SCD is read like an SSD: no specification of an ISD is read for the copy
		'.scd source → the copy of the instance is updated': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedOnceXml,
			sourceFileName: 'Q01.scd',
			expected: { fileType: 'SCD', iedInstances: ['first-ied'] },
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<FileTypeCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], testCase.sourceFileName, { type: 'text/xml' }),
			{ useCustomRecordsIds: true },
		)
		const sourceFile = project.openDocument(imported.documentId)
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: sourceFile.query,
			ref: scopeRef,
			anchor,
			scenario: 'template',
		})
		expect({
			fileType: report.target?.fileType,
			iedInstances: report.instances
				.filter((instance) => instance.rootRef?.tagName === 'IED')
				.map((instance) => instance.rootRef?.id ?? ''),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
