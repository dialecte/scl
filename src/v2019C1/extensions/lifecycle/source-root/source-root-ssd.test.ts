import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SourceRoot } from './source-root.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	sourceFileName: string
	expected: SourceRoot<'ssd'>
}

// A substation template may be an SCD: the root of its TEMPLATE scaffolding is read as for an SSD, whatever IEDs and
// communication the file carries beside it.
describe('query.lifecycle.sourceRoot.ssd - an SCD template', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'.scd template, one named bay under the scaffolding, an IED and its communication beside → found the bay':
			{
				// the bay B1 under the TEMPLATE scaffolding; the IED P1 connected on W01 beside it
				sourceXml: /* xml */ `
					<SCL ${ns} ${id}="scl-1">
						<Substation name="TEMPLATE" ${id}="substation-1">
							<VoltageLevel name="TEMPLATE" ${id}="voltage-level-1">
								<Bay name="B1" ${id}="bay-1"/>
							</VoltageLevel>
						</Substation>
						<Communication ${id}="communication-1">
							<SubNetwork name="W01" ${id}="sub-network-1">
								<ConnectedAP iedName="P1" apName="AP1" ${id}="connected-ap-1"/>
							</SubNetwork>
						</Communication>
						<IED name="P1" ${id}="ied-1">
							<AccessPoint name="AP1" ${id}="access-point-1"/>
						</IED>
					</SCL>
				`,
				sourceFileName: 'Q01.scd',
				expected: { kind: 'found', ref: { tagName: 'Bay', id: 'bay-1' } },
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		const imported = await project.importFile(
			new File([testCase.sourceXml], testCase.sourceFileName, { type: 'text/xml' }),
			{ useCustomRecordsIds: true },
		)
		const template = project.openDocument(imported.documentId)
		await expect(template.query.lifecycle.sourceRoot.ssd()).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
