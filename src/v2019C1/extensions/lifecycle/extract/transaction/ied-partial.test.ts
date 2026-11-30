/// <reference types="vite/client" />

import RealIedDataflowNoOwnerXml from './fixtures/ied-real-ied-dataflow-no-owner.xml?raw'
import RealIedFixNoOwnerXml from './fixtures/ied-real-ied-fix-no-owner.xml?raw'
import RealIedOwnFixXml from './fixtures/ied-real-ied-own-fix.xml?raw'
import RealIedReceivedDataflowXml from './fixtures/ied-real-ied-received-dataflow.xml?raw'
import RealIedReceivedFixUnconnectedXml from './fixtures/ied-real-ied-received-fix-unconnected.xml?raw'
import RealIedReceivedFixXml from './fixtures/ied-real-ied-received-fix.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { CidExtractParams, IidExtractParams } from './ied.types'
import type { IedExportRefusal } from '@/v2019C1/extensions/lifecycle/extract/query/export-options.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	fileType: 'CID' | 'IID'
}

type RefusalTestCase = TestCase & { expectedRefusal: IedExportRefusal }

const EXPORTS = {
	CID: {
		fileType: 'CID',
		iedRef: { tagName: 'IED', id: 'selected-ied' },
		interactingIeds: 'none',
		tool: 'TEST',
		who: 'test',
	},
	IID: {
		fileType: 'IID',
		iedRef: { tagName: 'IED', id: 'selected-ied' },
		tool: 'TEST',
		who: 'test',
	},
} as const satisfies {
	CID: Omit<CidExtractParams, 'sourceQuery'>
	IID: Omit<IidExtractParams, 'sourceQuery'>
}

const emptyTarget = /* xml */ `<SCL ${ns} ${id}="empty-target"/>`

const selectedIedRef = { tagName: 'IED', id: 'selected-ied' } as const

const selected = '/default:SCL/default:IED[@name="Selected"]'

function partialRefusal(engRight: 'fix' | 'dataflow'): RefusalTestCase['expectedRefusal'] {
	return {
		key: 'IED_PARTIAL',
		meta: { ied: selectedIedRef, engRight, owner: 'OtherProject', project: 'ProjectSource' },
	}
}

describe('extract IED as CID or IID - an IED the project holds only partly', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		// Selected is connected with an address, engRight fix, owned by OtherProject; the project is ProjectSource
		'IED received with the fix right, owned by another project, CID -> IED_PARTIAL, nothing written':
			{
				sourceXml: RealIedReceivedFixXml,
				targetXml: emptyTarget,
				fileType: 'CID',
				expectedRefusal: partialRefusal('fix'),
				expectedQueries: ['/default:SCL[count(*)=0]'],
			},
		// Same IED
		'IED received with the fix right, owned by another project, IID -> IED_PARTIAL, nothing written':
			{
				sourceXml: RealIedReceivedFixXml,
				targetXml: emptyTarget,
				fileType: 'IID',
				expectedRefusal: partialRefusal('fix'),
				expectedQueries: ['/default:SCL[count(*)=0]'],
			},
		// Selected has no connection, engRight fix, owned by OtherProject
		'IED received with the fix right, owned by another project, with no network address, CID -> IED_PARTIAL rather than IED_NOT_CONNECTED, nothing written':
			{
				sourceXml: RealIedReceivedFixUnconnectedXml,
				targetXml: emptyTarget,
				fileType: 'CID',
				expectedRefusal: partialRefusal('fix'),
				expectedQueries: ['/default:SCL[count(*)=0]'],
			},
		// Selected is connected with an address, engRight dataflow, owned by OtherProject
		'IED received with the dataflow right, owned by another project, IID -> IED_PARTIAL, nothing written':
			{
				sourceXml: RealIedReceivedDataflowXml,
				targetXml: emptyTarget,
				fileType: 'IID',
				expectedRefusal: partialRefusal('dataflow'),
				expectedQueries: ['/default:SCL[count(*)=0]'],
			},
		// Selected is connected with an address, engRight fix, holding no owner
		'IED with the fix right holding no owner, CID -> IED_PARTIAL, nothing written': {
			sourceXml: RealIedFixNoOwnerXml,
			targetXml: emptyTarget,
			fileType: 'CID',
			expectedRefusal: {
				key: 'IED_PARTIAL',
				meta: { ied: selectedIedRef, engRight: 'fix' },
			},
			expectedQueries: ['/default:SCL[count(*)=0]'],
		},
		// Selected is connected with an address, engRight dataflow, holding no owner
		'IED with the dataflow right holding no owner, IID -> IED_PARTIAL, nothing written': {
			sourceXml: RealIedDataflowNoOwnerXml,
			targetXml: emptyTarget,
			fileType: 'IID',
			expectedRefusal: {
				key: 'IED_PARTIAL',
				meta: { ied: selectedIedRef, engRight: 'dataflow' },
			},
			expectedQueries: ['/default:SCL[count(*)=0]'],
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<RefusalTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const refused = await target
			.transaction(async function exportIed(tx) {
				return tx.lifecycle.extract.ied({
					...EXPORTS[testCase.fileType],
					sourceQuery: source.query,
				})
			})
			.then(
				() => undefined,
				(error: unknown) => error,
			)
		const reported = toDialecteError(refused)
		expect({ key: reported?.key, meta: reported?.meta }).toEqual(testCase.expectedRefusal)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe("extract IED as CID or IID - the project's own IED set to fix while lent out", () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// Selected is engRight fix owned by ProjectSource, the project's Header id
		'own IED set to fix, IID -> written with its owner': {
			sourceXml: RealIedOwnFixXml,
			targetXml: emptyTarget,
			fileType: 'IID',
			expectedQueries: [`${selected}[@engRight="fix"][@owner="ProjectSource"]`],
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const exported = target.transaction(async function exportIed(tx) {
			return tx.lifecycle.extract.ied({ ...EXPORTS[testCase.fileType], sourceQuery: source.query })
		})
		await expect(exported).resolves.toMatchObject({
			fileName: `Selected.${testCase.fileType.toLowerCase()}`,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
