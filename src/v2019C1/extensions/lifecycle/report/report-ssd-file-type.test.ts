import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

/** A substation template: one bay under the TEMPLATE scaffolding, holding one function, whatever its extension. */
const sourceXml = /* xml */ `
	<SCL ${ns} ${id}="source-root">
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Q01" uuid="30000000-0000-4000-8000-000000000001" ${id}="source-bay">
					<Function name="PROT" uuid="30000000-0000-4000-8000-000000000002" ${id}="source-function"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
			<!-- no bay yet -->
		</Substation>
	</SCL>
`

type ReportedCase = SclTest.BaseXmlTestCase & {
	sourceFileName: string
	expected: { fileType: SclFileType | undefined }
}

// A substation template is placed from an SSD or an SCD: the report's target names the type of file the source is,
// read from its extension.
describe('query.lifecycle.report (ssd) - the type of file a substation template is placed from', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		'.ssd source → reported, the target names SSD': {
			sourceXml,
			targetXml: projectXml,
			sourceFileName: 'Q01.ssd',
			expected: { fileType: 'SSD' },
		},
		'.scd source → reported, the target names SCD': {
			sourceXml,
			targetXml: projectXml,
			sourceFileName: 'Q01.scd',
			expected: { fileType: 'SCD' },
		},
		'.xml source → reported, the target names SCD': {
			sourceXml,
			targetXml: projectXml,
			sourceFileName: 'Q01.xml',
			expected: { fileType: 'SCD' },
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<ReportedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], testCase.sourceFileName, { type: 'text/xml' }),
			{ useCustomRecordsIds: true },
		)
		const sourceFile = project.openDocument(imported.documentId)
		const reported = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: sourceFile.query,
			ref: scopeRef,
			anchor,
		})
		expect({ fileType: reported.target?.fileType }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type RefusedCase = SclTest.BaseXmlTestCase & {
	sourceFileName: string
	expected: { key: string; meta: Record<string, unknown> }
}

// Another type of file is no substation template: refused, the project left as it was.
describe('query.lifecycle.report (ssd) - a source that is no substation template', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'.icd source → refused, an ICD is no substation template': {
			sourceXml,
			targetXml: projectXml,
			sourceFileName: 'Q01.icd',
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'sourceExtension', value: '.icd', reason: 'source-extension' },
			},
			expectedQueries: ['//default:Substation[@name="S1"]/default:VoltageLevel[@name="E1"]'],
			unexpectedQueries: ['//default:Bay'],
		},
		'.fsd source → refused, a function template is no substation template': {
			sourceXml,
			targetXml: projectXml,
			sourceFileName: 'Q01.fsd',
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'sourceExtension', value: '.fsd', reason: 'source-extension' },
			},
			expectedQueries: ['//default:Substation[@name="S1"]/default:VoltageLevel[@name="E1"]'],
			unexpectedQueries: ['//default:Bay'],
		},
		'.asd source → refused, an application template is no substation template': {
			sourceXml,
			targetXml: projectXml,
			sourceFileName: 'Q01.asd',
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'sourceExtension', value: '.asd', reason: 'source-extension' },
			},
			expectedQueries: ['//default:Substation[@name="S1"]/default:VoltageLevel[@name="E1"]'],
			unexpectedQueries: ['//default:Bay'],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<RefusedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], testCase.sourceFileName, { type: 'text/xml' }),
			{ useCustomRecordsIds: true },
		)
		const sourceFile = project.openDocument(imported.documentId)
		const refusal = await target.query.lifecycle
			.report({ verb: 'ssd', sourceQuery: sourceFile.query, ref: scopeRef, anchor })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type CreatedCase = SclTest.BaseXmlTestCase & {
	expected: { fileType: SclFileType | undefined }
}

// An import refuses a file without an extension: the source is a document created without one in the act, holding the
// bay Q01 under the TEMPLATE scaffolding; the runner's own source document is left empty.
describe('query.lifecycle.report (ssd) - a substation template without an extension', () => {
	const testCases: SclTest.TestCases<CreatedCase> = {
		'no extension → reported, the target names SCD': {
			sourceXml: /* xml */ `<SCL ${ns} ${id}="unused-runner-source"/>`,
			targetXml: projectXml,
			expected: { fileType: 'SCD' },
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<CreatedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const documentId = await project.initEmptyDocument({ name: 'Q01', extension: '' })
		const sourceFile = project.openDocument(documentId)
		const bay = await sourceFile.transaction(async function holdBay(tx) {
			const root = await tx.getRoot()
			const substation = await tx.addChild(root, {
				tagName: 'Substation',
				attributes: { name: 'TEMPLATE' },
			})
			const voltageLevel = await tx.addChild(substation, {
				tagName: 'VoltageLevel',
				attributes: { name: 'TEMPLATE' },
			})
			const created = await tx.addChild(voltageLevel, {
				tagName: 'Bay',
				attributes: { name: 'Q01' },
			})
			return { tagName: 'Bay', id: created.id } as const
		})
		const reported = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: sourceFile.query,
			ref: bay,
			anchor,
		})
		expect({ fileType: reported.target?.fileType }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
