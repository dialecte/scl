import realIedWithEntries from '../../extensions/lifecycle/extract/transaction/fixtures/cid-real-ied-beside-another.xml?raw'
import specifiedIed from '../../extensions/lifecycle/extract/transaction/fixtures/selected-ied-specified-by-the-source-scd-beside-an-unrelated-ied.xml?raw'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// Selected is a real IED holding two entries (the project's file and another project's) and a connection. A file written
// from it is a copy the project asks nothing of: the IED keeps its entries as they are and none is added for the file
// the extract writes.
const emptyTarget = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} ${CUSTOM_RECORD_ID_ATTRIBUTE}="empty-target"/>`
const selected = '/default:SCL/default:IED[@name="Selected"]'
const common = {
	iedRef: { tagName: 'IED', id: 'selected-ied' },
	tool: 'TEST',
	who: 'test',
} as const
const entries = `${selected}/default:MinRequestedSCDFiles/default:MinRequestedSCDFile`

describe('extract of a real IED as a CID - its entries end as they were in the source', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the two entries kept, none for the new file': {
			sourceXml: realIedWithEntries,
			targetXml: emptyTarget,
			expectedQueries: [
				`${selected}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=2]`,
				`${entries}[@fileUuid="10000000-0000-4000-8000-000000000001"][@version="1"]`,
				`${entries}[@fileUuid="10000000-0000-4000-8000-000000000005"][@version="2"]`,
			],
			unexpectedQueries: [`${entries}[@fileUuid = /default:SCL/default:Header/@uuid]`],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const exported = await target.transaction(async function extractIed(tx) {
			return tx.lifecycle.extract.ied({
				...common,
				fileType: 'CID',
				interactingIeds: 'none',
				sourceQuery: source.query,
			})
		})
		expect(exported.fileName).toBe('Selected.cid')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('extract of a real IED as an IID - its entries end as they were in the source', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the two entries kept, none for the new file': {
			sourceXml: realIedWithEntries,
			targetXml: emptyTarget,
			expectedQueries: [
				`${selected}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=2]`,
				`${entries}[@fileUuid="10000000-0000-4000-8000-000000000001"][@version="1"]`,
				`${entries}[@fileUuid="10000000-0000-4000-8000-000000000005"][@version="2"]`,
			],
			unexpectedQueries: [`${entries}[@fileUuid = /default:SCL/default:Header/@uuid]`],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const exported = await target.transaction(async function extractIed(tx) {
			return tx.lifecycle.extract.ied({ ...common, fileType: 'IID', sourceQuery: source.query })
		})
		expect(exported.fileName).toBe('Selected.iid')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('extract of a real IED as an ICD - no entry is added for the file written', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the file written holds no entry for itself': {
			sourceXml: realIedWithEntries,
			targetXml: emptyTarget,
			expectedQueries: [
				`//default:IED[not(.//default:MinRequestedSCDFile[@fileUuid = /default:SCL/default:Header/@uuid])]`,
			],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await target.transaction(async function extractIed(tx) {
			return tx.lifecycle.extract.ied({ ...common, fileType: 'ICD', sourceQuery: source.query })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('extract of a specification IED as an ISD instance - no entry is added for the file written', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the file written holds no entry for itself': {
			sourceXml: specifiedIed,
			targetXml: emptyTarget,
			expectedQueries: [
				`//default:IED[not(.//default:MinRequestedSCDFile[@fileUuid = /default:SCL/default:Header/@uuid])]`,
			],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await target.transaction(async function extractIed(tx) {
			return tx.lifecycle.extract.ied({
				...common,
				fileType: 'ISD',
				kind: 'instance',
				inputs: 'none',
				issuer: 'TEST_ISSUER',
				sourceQuery: source.query,
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('extract of a specification IED as an ISD template - no entry is added for the file written', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the file written holds no entry for itself': {
			sourceXml: specifiedIed,
			targetXml: emptyTarget,
			expectedQueries: [
				`//default:IED[not(.//default:MinRequestedSCDFile[@fileUuid = /default:SCL/default:Header/@uuid])]`,
			],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await target.transaction(async function extractIed(tx) {
			return tx.lifecycle.extract.ied({
				...common,
				fileType: 'ISD',
				kind: 'template',
				inputs: 'none',
				issuer: 'TEST_ISSUER',
				sourceQuery: source.query,
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
