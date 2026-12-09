import { writeProvenance } from './write-provenance'

import { describe, expect } from 'vitest'

import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	runSclTestCases,
} from '@/v2019C1/test/hydrated-test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

type TestCase = SclTest.BaseXmlTestCase & {
	rootId: string
	/** The `changed` flag the writer returns: whether it altered what the document records. */
	expectedChanged: boolean
}

describe('writeProvenance - an application records one source file, the latest', () => {
	const ID = CUSTOM_RECORD_ID_ATTRIBUTE
	const ns = ALL_XMLNS_NAMESPACES

	const testCases: SclTest.TestCases<TestCase> = {
		'an application recording another file: its one reference is rewritten to the source file, the latest source wins':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${ID}="scl-1">
					<Header id="h" uuid="doc-uuid" version="3" revision="C" ${ID}="hdr-1"/>
					<Substation name="S1" ${ID}="sub-1">
						<Private type="eIEC61850-6-100" ${ID}="priv-1">
							<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="app-uuid" ${ID}="app-1">
								<eIEC61850-6-100:ApplicationSclRef ${ID}="appref-1">
									<eIEC61850-6-100:SclFileReference fileType="ASD" fileName="template.asd" fileUuid="template-uuid" version="1" revision="A" ${ID}="appscl-a"/>
								</eIEC61850-6-100:ApplicationSclRef>
							</eIEC61850-6-100:Application>
						</Private>
					</Substation>
				</SCL>
			`,
				rootId: 'app-1',
				expectedChanged: true,
				expectedQueries: [
					'//v2019C1:ApplicationSclRef/v2019C1:SclFileReference[@fileType="ASD"][@fileUuid="doc-uuid"][@version="3"][@revision="C"]',
				],
				unexpectedQueries: [
					'//v2019C1:SclFileReference[@fileUuid="template-uuid"]',
					'//v2019C1:ApplicationSclRef[2]',
					'//v2019C1:ApplicationSclRef/v2019C1:SclFileReference[2]',
				],
			},

		'an application whose ApplicationSclRef holds no reference yet: the source file is recorded in that wrapper':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${ID}="scl-1">
					<Header id="h" uuid="doc-uuid" version="3" revision="C" ${ID}="hdr-1"/>
					<Substation name="S1" ${ID}="sub-1">
						<Private type="eIEC61850-6-100" ${ID}="priv-1">
							<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="app-uuid" ${ID}="app-1">
								<eIEC61850-6-100:ApplicationSclRef ${ID}="appref-1">
									<eIEC61850-6-100:Text ${ID}="appref-text">made by hand</eIEC61850-6-100:Text>
								</eIEC61850-6-100:ApplicationSclRef>
							</eIEC61850-6-100:Application>
						</Private>
					</Substation>
				</SCL>
			`,
				rootId: 'app-1',
				expectedChanged: true,
				expectedQueries: [
					'//v2019C1:ApplicationSclRef/v2019C1:SclFileReference[@fileType="ASD"][@fileUuid="doc-uuid"][@version="3"][@revision="C"]',
				],
				unexpectedQueries: [
					'//v2019C1:ApplicationSclRef[2]',
					'//v2019C1:ApplicationSclRef/v2019C1:SclFileReference[2]',
				],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		const written = source.transaction(async (tx) => {
			return writeProvenance(tx, {
				sourceQuery: source.query,
				target: {
					anchor: 'application',
					root: {
						tagName: 'Application',
						id: testCase.rootId,
					} as unknown as Scl.Ref<'Application'>,
				},
			})
		})
		await expect(
			written,
			'the write is accepted, not refused with MAX_OCCURRENCES_REACHED',
		).resolves.toBeDefined()
		const result = await written
		expect(result.changed, 'changed').toBe(testCase.expectedChanged)

		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
