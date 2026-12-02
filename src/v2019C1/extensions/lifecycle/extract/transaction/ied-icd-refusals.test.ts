/// <reference types="vite/client" />

import RealIedConnectedXml from './fixtures/cid-real-ied-connected.xml?raw'
import SpecificationIedConnectedXml from './fixtures/cid-specification-ied-connected.xml?raw'
import RealIedReceivedFixXml from './fixtures/ied-real-ied-received-fix.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { IcdExtractParams } from './ied.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	options?: Record<string, unknown>
	expectedRefusal: { key: string; meta?: Record<string, unknown> }
}

const ICD = {
	fileType: 'ICD',
	iedRef: { tagName: 'IED', id: 'selected-ied' },
	tool: 'TEST',
	who: 'test',
} as const satisfies Omit<IcdExtractParams, 'sourceQuery'>

const emptyTarget = /* xml */ `<SCL ${ns} ${id}="empty-target"/>`

const selectedIedRef = { tagName: 'IED', id: 'selected-ied' }

describe('extract IED as ICD - refusals', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// Selected is a specification IED
		'specification IED -> IED_NOT_IMPLEMENTED, nothing written': {
			sourceXml: SpecificationIedConnectedXml,
			targetXml: emptyTarget,
			expectedRefusal: { key: 'IED_NOT_IMPLEMENTED', meta: { ied: selectedIedRef } },
			expectedQueries: ['/default:SCL[count(*)=0]'],
		},
		// Selected is a real IED with an address
		'substation part asked, an option of a CID or an IID -> OPTION_NOT_AVAILABLE, nothing written':
			{
				sourceXml: RealIedConnectedXml,
				targetXml: emptyTarget,
				options: { includeSubstation: true },
				expectedRefusal: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'includeSubstation', value: 'true' },
				},
				expectedQueries: ['/default:SCL[count(*)=0]'],
			},
		// Selected holds the fix right, owned by OtherProject; the project is ProjectSource
		'IED received with the fix right, owned by another project -> IED_PARTIAL, nothing written': {
			sourceXml: RealIedReceivedFixXml,
			targetXml: emptyTarget,
			expectedRefusal: {
				key: 'IED_PARTIAL',
				meta: {
					ied: selectedIedRef,
					engRight: 'fix',
					owner: 'OtherProject',
					project: 'ProjectSource',
				},
			},
			expectedQueries: ['/default:SCL[count(*)=0]'],
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const refused = await target
			.transaction(async function exportIcd(tx) {
				return tx.lifecycle.extract.ied({
					...ICD,
					...(testCase.options as Partial<IcdExtractParams>),
					sourceQuery: source.query,
				})
			})
			.then(
				() => undefined,
				(error: unknown) => error,
			)
		const reported = toDialecteError(refused)
		expect({ key: reported?.key, meta: reported?.meta }).toMatchObject(testCase.expectedRefusal)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
