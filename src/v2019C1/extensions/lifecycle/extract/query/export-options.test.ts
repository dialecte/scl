/// <reference types="vite/client" />

import RealIedConnectedXml from '../transaction/fixtures/cid-real-ied-connected.xml?raw'
import RealIedConnectionWithoutAddressXml from '../transaction/fixtures/cid-real-ied-connection-without-address.xml?raw'
import SpecificationIedConnectedXml from '../transaction/fixtures/cid-specification-ied-connected.xml?raw'
import RealIedReceivedFixProjectUnnamedXml from '../transaction/fixtures/ied-real-ied-received-fix-project-unnamed.xml?raw'
import RealIedReceivedFixXml from '../transaction/fixtures/ied-real-ied-received-fix.xml?raw'
import SpecificationIedReceivedFixXml from '../transaction/fixtures/ied-specification-ied-received-fix.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedExportOption } from './export-options.types'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & { expected: IedExportOption[] }

const selectedIedRef = { tagName: 'IED', id: 'selected-ied' } as const

const partialRefusal = {
	key: 'IED_PARTIAL',
	meta: { ied: selectedIedRef, engRight: 'fix', owner: 'OtherProject', project: 'ProjectSource' },
} as const

describe('query.lifecycle.exportOptions - the files an IED can be exported as', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// Selected is a real IED whose connection holds an address
		'real IED with an address -> CID, IID and ICD offered, ISD refused as for an implemented IED': {
			sourceXml: RealIedConnectedXml,
			expected: [
				{
					fileType: 'ISD',
					offered: false,
					refusal: { key: 'IED_NOT_SPECIFICATION', meta: { ied: selectedIedRef } },
				},
				{ fileType: 'CID', offered: true },
				{ fileType: 'IID', offered: true },
				{ fileType: 'ICD', offered: true },
			],
		},
		// Selected is a real IED whose only connection holds no address
		'real IED whose connection holds no address -> CID refused as not connected, IID and ICD offered':
			{
				sourceXml: RealIedConnectionWithoutAddressXml,
				expected: [
					{
						fileType: 'ISD',
						offered: false,
						refusal: { key: 'IED_NOT_SPECIFICATION', meta: { ied: selectedIedRef } },
					},
					{
						fileType: 'CID',
						offered: false,
						refusal: { key: 'IED_NOT_CONNECTED', meta: { ied: selectedIedRef } },
					},
					{ fileType: 'IID', offered: true },
					{ fileType: 'ICD', offered: true },
				],
			},
		// Selected is connected with an address, engRight fix, owned by OtherProject; the document's Header id is ProjectSource
		'IED received with the fix right, owned by another project -> CID, IID and ICD refused as held partly':
			{
				sourceXml: RealIedReceivedFixXml,
				expected: [
					{
						fileType: 'ISD',
						offered: false,
						refusal: { key: 'IED_NOT_SPECIFICATION', meta: { ied: selectedIedRef } },
					},
					{ fileType: 'CID', offered: false, refusal: partialRefusal },
					{ fileType: 'IID', offered: false, refusal: partialRefusal },
					{ fileType: 'ICD', offered: false, refusal: partialRefusal },
				],
			},
		// Selected is a specification IED
		'specification IED -> ISD offered, CID, IID and ICD refused as not a real IED': {
			sourceXml: SpecificationIedConnectedXml,
			expected: [
				{ fileType: 'ISD', offered: true },
				{
					fileType: 'CID',
					offered: false,
					refusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
				},
				{
					fileType: 'IID',
					offered: false,
					refusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
				},
				{
					fileType: 'ICD',
					offered: false,
					refusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
				},
			],
		},
		// Selected is a specification IED with engRight fix, owned by OtherProject
		'specification IED with the fix right, owned by another project -> ISD offered, CID, IID and ICD refused as not a real IED':
			{
				sourceXml: SpecificationIedReceivedFixXml,
				expected: [
					{ fileType: 'ISD', offered: true },
					{
						fileType: 'CID',
						offered: false,
						refusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
					},
					{
						fileType: 'IID',
						offered: false,
						refusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
					},
					{
						fileType: 'ICD',
						offered: false,
						refusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
					},
				],
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			await expect(
				source.query.lifecycle.exportOptions({ iedRef: selectedIedRef }),
			).resolves.toEqual(testCase.expected)
		},
	})
})

describe('query.lifecycle.exportOptions - a document naming itself in no Header id', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// Selected is engRight fix owned by OtherProject; the document's Header id is empty
		'IED received with the fix right, owned by another project, the document holding an empty Header id -> ASSERTION_FAILED':
			{ sourceXml: RealIedReceivedFixProjectUnnamedXml },
	}

	runSclTestCases.withoutExport({
		testCases,
		act: async ({ source }) => {
			const refused = await source.query.lifecycle.exportOptions({ iedRef: selectedIedRef }).then(
				() => undefined,
				(error: unknown) => error,
			)
			expect(toDialecteError(refused)?.key).toBe('ASSERTION_FAILED')
		},
	})
})
