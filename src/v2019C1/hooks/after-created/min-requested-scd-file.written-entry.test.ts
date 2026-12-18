import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl, Config } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'
import type * as Core from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const projectUuid = '11111111-2222-3333-4444-555555555555'
const otherProjectUuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

/** Add an entry to the IED's wrapper in one transaction; the ref the add returns. */
async function addEntry(params: {
	document: Core.Document<Config>
	attributes: Scl.AttributesValueObjectOf<'MinRequestedSCDFile'>
}) {
	const { document, attributes } = params
	return document.transaction(async (tx) =>
		tx.addChild(
			{ tagName: 'MinRequestedSCDFiles', id: 'wrapper' },
			{ tagName: 'MinRequestedSCDFile', attributes },
		),
	)
}

describe('afterCreated — MinRequestedSCDFile', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		act: (document: Core.Document<Config>) => Promise<void>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// The entry the operation wrote survives and takes the managed values of the entry it absorbs (never the Header's).
		'own entry added to an IED listing the project at 1/A while the Header is 2/B → the written entry survives holding 1/A':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="root">
					<Header ${id}="header" id="Project" uuid="${projectUuid}" version="2" revision="B" />
					<IED ${id}="protection" name="Protection">
						<AccessPoint ${id}="protection-access-point" name="AP1" />
						<MinRequestedSCDFiles ${id}="wrapper">
							<MinRequestedSCDFile ${id}="listed-entry" fileType="SCD" fileUuid="${projectUuid}" version="1" revision="A" />
						</MinRequestedSCDFiles>
					</IED>
				</SCL>
			`,
				act: async (document) => {
					await addEntry({
						document,
						attributes: {
							fileType: 'SCD',
							fileUuid: projectUuid,
							version: '5',
							revision: 'Q',
						},
					})
				},
				expectedQueries: [
					`//default:MinRequestedSCDFile[@fileUuid="${projectUuid}"][@version="1"][@revision="A"]`,
				],
				unexpectedQueries: [
					`//default:MinRequestedSCDFile[@fileUuid="${projectUuid}"][2]`,
					`//default:MinRequestedSCDFile[@version="2"]`,
					`//default:MinRequestedSCDFile[@version="5"]`,
				],
			},

		'second entry of another project added to an IED listing it at 9/Z → one entry of that project, 9/Z, no Header value':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="root">
					<Header ${id}="header" id="Project" uuid="${projectUuid}" version="2" revision="B" />
					<IED ${id}="protection" name="Protection">
						<AccessPoint ${id}="protection-access-point" name="AP1" />
						<MinRequestedSCDFiles ${id}="wrapper">
							<MinRequestedSCDFile ${id}="listed-entry" fileType="SCD" fileUuid="${otherProjectUuid}" version="9" revision="Z" />
						</MinRequestedSCDFiles>
					</IED>
				</SCL>
			`,
				act: async (document) => {
					await addEntry({
						document,
						attributes: {
							fileType: 'SCD',
							fileUuid: otherProjectUuid,
							version: '1',
							revision: 'A',
						},
					})
				},
				expectedQueries: [
					`//default:MinRequestedSCDFile[@fileUuid="${otherProjectUuid}"][@version="9"][@revision="Z"]`,
				],
				unexpectedQueries: [
					`//default:MinRequestedSCDFile[@fileUuid="${otherProjectUuid}"][2]`,
					`//default:MinRequestedSCDFile[@fileUuid="${otherProjectUuid}"][@version="2"]`,
					`//default:MinRequestedSCDFile[@fileUuid="${otherProjectUuid}"][@version="1"]`,
				],
			},

		'entry added through addChild → the ref it returns still resolves after the commit': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="root">
					<Header ${id}="header" id="Project" uuid="${projectUuid}" version="2" revision="B" />
					<IED ${id}="protection" name="Protection">
						<AccessPoint ${id}="protection-access-point" name="AP1" />
						<MinRequestedSCDFiles ${id}="wrapper">
							<MinRequestedSCDFile ${id}="listed-entry" fileType="SCD" fileUuid="${projectUuid}" version="2" revision="B" />
						</MinRequestedSCDFiles>
					</IED>
				</SCL>
			`,
			act: async (document) => {
				const written = await addEntry({
					document,
					attributes: {
						fileType: 'SCD',
						fileUuid: projectUuid,
						version: '2',
						revision: 'B',
					},
				})
				const resolved = await document.query.getRecord(written)
				expect(resolved).toBeDefined()
			},
			expectedQueries: [`//default:MinRequestedSCDFile[@fileUuid="${projectUuid}"][@version="2"]`],
			unexpectedQueries: [`//default:MinRequestedSCDFile[@fileUuid="${projectUuid}"][2]`],
		},

		"user attributes set on the listed and the added entry → the written entry's win": {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="root">
					<Header ${id}="header" id="Project" uuid="${projectUuid}" version="2" revision="B" />
					<IED ${id}="protection" name="Protection">
						<AccessPoint ${id}="protection-access-point" name="AP1" />
						<MinRequestedSCDFiles ${id}="wrapper">
							<MinRequestedSCDFile ${id}="listed-entry" fileType="SCD" fileUuid="${projectUuid}" version="2" revision="B" fileName="listed.scd" desc="listed" />
						</MinRequestedSCDFiles>
					</IED>
				</SCL>
			`,
			act: async (document) => {
				await addEntry({
					document,
					attributes: {
						fileType: 'SCD',
						fileUuid: projectUuid,
						version: '2',
						revision: 'B',
						fileName: 'added.scd',
						desc: 'added',
					},
				})
			},
			expectedQueries: [
				`//default:MinRequestedSCDFile[@fileUuid="${projectUuid}"][@fileName="added.scd"][@desc="added"]`,
			],
			unexpectedQueries: [`//default:MinRequestedSCDFile[@fileName="listed.scd"]`],
		},

		"entry of the listed project added after another project's entry → the survivor sits where the written entry sits, last":
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="root">
					<Header ${id}="header" id="Project" uuid="${projectUuid}" version="2" revision="B" />
					<IED ${id}="protection" name="Protection">
						<AccessPoint ${id}="protection-access-point" name="AP1" />
						<MinRequestedSCDFiles ${id}="wrapper">
							<MinRequestedSCDFile ${id}="listed-entry" fileType="SCD" fileUuid="${projectUuid}" version="2" revision="B" />
							<MinRequestedSCDFile ${id}="other-entry" fileType="SCD" fileUuid="${otherProjectUuid}" version="9" revision="Z" />
						</MinRequestedSCDFiles>
					</IED>
				</SCL>
			`,
				act: async (document) => {
					await addEntry({
						document,
						attributes: {
							fileType: 'SCD',
							fileUuid: projectUuid,
							version: '2',
							revision: 'B',
							fileName: 'added.scd',
						},
					})
				},
				expectedQueries: [
					`//default:MinRequestedSCDFiles/default:MinRequestedSCDFile[1][@fileUuid="${otherProjectUuid}"]`,
					`//default:MinRequestedSCDFiles/default:MinRequestedSCDFile[2][@fileUuid="${projectUuid}"][@fileName="added.scd"]`,
				],
			},
	}

	runSclTestCases.withExport({
		testCases,
		act: async ({ source, testCase }) => {
			await testCase.act(source)
			return { assertOn: 'source' }
		},
	})
})
