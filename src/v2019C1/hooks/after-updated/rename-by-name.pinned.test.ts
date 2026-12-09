/// <reference types="vite/client" />
import { addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'

import { toRawRecord } from '@dialecte/core/helpers'
import { describe, expect } from 'vitest'

import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { followTupleTargetRename } from '@/v2019C1/hooks/shared/tuple-reference-rename'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>('./fixtures/*.xml', {
	query: '?raw',
	import: 'default',
	eager: true,
})

const specificationIed = FIXTURES['./fixtures/lnodes-specified-on-a-specification-ied.xml']
const namesOnlyConnectedAp = FIXTURES['./fixtures/access-point-names-only-connected-ap.xml']
const controlBlocks = FIXTURES['./fixtures/control-blocks-and-their-addresses.xml']

/** The records the store calls move, counted by the dev perf counters. */
const RECORDS_MOVED = [
	'core::store::records.get',
	'core::store::records.getMany',
	'core::store::records.getByTagName',
	'core::store::records.getByAttributes',
	'core::store::records.getByDocumentId',
] as const

/** The query methods that read a record given as a record without the store (its attributes); left out of the calls. */
const RECORD_READERS = new Set(['getAttributes', 'getAttribute'])

/**
 * The node project runs on the in-memory store (a node test process has no `window`), the browser projects on the local
 * store (IndexedDB).
 */
const ON_IN_MEMORY_STORE = typeof window === 'undefined'

/** What a rename's reads cost: the query calls by name and the records the store moved. */
type Cost = { calls: Record<string, number>; recordsMoved: number }

/** A rename: the element and the attributes it writes. */
type Rename = {
	tagName: 'AccessPoint' | 'LDevice' | 'GSEControl'
	id: string
	attributes: Record<string, string>
}

/**
 * The reads of the tuple rename of `rename`, on the document (no referrer written yet): the query calls by name
 * (the reads of a record given as one left out) and the records the store moved.
 */
async function costOfRename(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	rename: Rename
	/** Writes made in a transaction before the rename is read: the follow then judges the rename over that transaction. */
	before?: (tx: Scl.Transaction) => Promise<void>
}): Promise<Cost> {
	const { source, rename, before } = params
	let transaction: readonly Scl.Operation[] = []
	if (before) {
		await source.transaction(async function writeBefore(tx) {
			await before(tx)
			transaction = [...tx.getStagedOperations()]
		})
	}
	return await measureRename({ source, rename, transaction })
}

/** The reads of the follow of `rename` over the document, counted. */
async function measureRename(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	rename: Rename
	transaction: readonly Scl.Operation[]
}): Promise<Cost> {
	const { source, rename } = params
	const ref = { tagName: rename.tagName, id: rename.id } as Scl.Ref<Scl.ElementsOf>
	const stored = await source.query.getRecord(ref)
	if (!stored) throw new Error(`no ${ref.tagName} ${ref.id} in the fixture`)
	const oldRecord = toRawRecord(stored) as Scl.RawRecord<Scl.ElementsOf>
	const newRecord: Scl.RawRecord<Scl.ElementsOf> = {
		...oldRecord,
		attributes: oldRecord.attributes.map((attribute) =>
			attribute.name in rename.attributes
				? { ...attribute, value: rename.attributes[attribute.name] }
				: attribute,
		),
	}
	const { query, calls } = countDocumentQueryReads(source.query)
	source.perf.reset()
	await followTupleTargetRename(query, {
		oldRecord,
		newRecord,
		guard: createGuardReads(query, { transaction: params.transaction }),
	})
	const report = source.perf.report()
	const byMethod: Record<string, number> = {}
	for (const { method } of calls()) {
		if (!RECORD_READERS.has(method)) byMethod[method] = (byMethod[method] ?? 0) + 1
	}
	const recordsMoved = RECORDS_MOVED.reduce((sum, key) => sum + (report[key]?.count ?? 0), 0)
	return { calls: byMethod, recordsMoved }
}

// lnodes-specified-on-a-specification-ied.xml: the specification IED S1 is named by the specified namings of its LNodes.
// The follow writes the new name in place: the attribute keeps its position among the others, which the export reads.
describe('the specification IED renamed keeps the position of the sIedName it writes', () => {
	type TestCase = SclTest.BaseXmlTestCase

	const testCases: SclTest.TestCases<TestCase> = {
		'P1: the specification IED S1 renamed S9 -> every specified naming naming it takes S9 as its first attribute, written in place':
			{
				sourceXml: specificationIed,
				expectedQueries: [
					'//v2019C1:LNodeSpecNaming[@sIedName="S9"][@sLdInst="CTRL"][@sLnClass="CILO"][@sLnInst="1"]',
				],
				unexpectedQueries: ['//v2019C1:LNodeSpecNaming[@sIedName="S1"]'],
			},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ project, source }) => {
			await source.transaction(async function renameAndInspect(tx) {
				await tx.update({ tagName: 'IED', id: 's1' }, { attributes: { name: 'S9' } })
				const written = tx
					.getStagedOperations()
					.filter(
						(operation) =>
							operation.status === 'updated' && operation.newRecord?.tagName === 'LNodeSpecNaming',
					)
					.map((operation) => operation.newRecord?.attributes[0]?.name)
				expect(written).toEqual(['sIedName', 'sIedName', 'sIedName', 'sIedName'])
			})
			const { file } = await project.export({
				documentId: source.documentId,
				indent: false,
				withDatabaseIds: false,
			})
			const exported = await file.text()
			expect(exported).toContain(
				'<eIEC61850-6-100:LNodeSpecNaming sIedName="S9" sLdInst="CTRL" sLnClass="CILO" sLnInst="1"/>',
			)
			return { assertOn: 'source' }
		},
	})
})

// The reads of an access point rename: the four rows of the reads table, the IED name shared or not, with a ServerAt
// in the IED or without.
describe('an access point rename finds its by-name references by the calls it makes today', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		rename: Rename
		/** Writes made before the rename is read, in the transaction that reads it. */
		before?: (tx: Scl.Transaction) => Promise<void>
		expected: Cost['calls']
	}

	/** Another IED takes the name P1 and gives it back: the access point renamed is then in an IED whose name was shared. */
	function takesTheNameP1(params: { ied: string; name: string }) {
		const { ied, name } = params
		return async function renameIedOntoP1AndBack(tx: Scl.Transaction): Promise<void> {
			await tx.update({ tagName: 'IED', id: ied }, { attributes: { name: 'P1' } })
			await tx.update({ tagName: 'IED', id: ied }, { attributes: { name } })
		}
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'P2: AP1 renamed AP9, the IED name shared, no ServerAt -> the calls counted': {
			sourceXml: namesOnlyConnectedAp,
			before: takesTheNameP1({ ied: 'f', name: 'F' }),
			rename: { tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP9' } },
			expected: { getRecord: 1, findByAttributes: 14, getRecords: 1, getTree: 1, findAncestors: 1 },
		},
		'P2: AP1 renamed AP9, the IED name shared, a ServerAt in the IED -> the calls counted': {
			sourceXml: controlBlocks,
			before: takesTheNameP1({ ied: 'p2', name: 'P2' }),
			rename: { tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP9' } },
			expected: { getRecord: 1, findByAttributes: 17, getRecords: 2, getTree: 1, findAncestors: 1 },
		},
		'P2: AP1 renamed AP9, the IED name not shared, no ServerAt -> the calls counted': {
			sourceXml: namesOnlyConnectedAp,
			rename: { tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP9' } },
			expected: { getRecord: 1, findByAttributes: 19, getRecords: 1, getTree: 1, findAncestors: 1 },
		},
		'P2: AP1 renamed AP9, the IED name not shared, a ServerAt in the IED -> the calls counted': {
			sourceXml: controlBlocks,
			rename: { tagName: 'AccessPoint', id: 'p1-ap1', attributes: { name: 'AP9' } },
			expected: { getRecord: 1, findByAttributes: 22, getRecords: 2, getTree: 1, findAncestors: 1 },
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		dev: { perf: true },
		act: async ({ source, testCase }) => {
			const { calls } = await costOfRename({
				source,
				rename: testCase.rename,
				before: testCase.before,
			})
			expect(calls).toEqual(testCase.expected)
		},
	})
})

/** A GSE naming gcb3 of LD0 by names alone, which a first transaction creates (the commit binds none to a control block that was there before). */
async function createNamesOnlyAddress(
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source'],
) {
	await source.transaction(async function addNamesOnlyGse(tx) {
		await addNamesOnlyAddress({
			tx,
			connectedAp: 'p1-ap1-connected',
			tagName: 'GSE',
			ldInst: 'LD0',
			cbName: 'gcb3',
		})
	})
}

// control-blocks-and-their-addresses.xml: P1's LD0 holds the control blocks gcb1 and gcb3; P2 holds an LD0 as well. The
// GSE naming gcb3 of LD0 by names alone is what the renames of the logical device and of the control block look for.
describe('a logical device rename finds the address naming it by names alone by the calls it makes today', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		rename: Rename
		expected: Cost['calls']
		/** The records moved on the in-memory store, and on IndexedDB: no more than today's. */
		recordsMovedAtMost: { inMemory: number; indexedDb: number }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'P3: LD0 of P1 renamed LD5, another IED holding an LD0, a names-only GSE of LD0 -> the calls stay and no more records are read':
			{
				sourceXml: controlBlocks,
				rename: { tagName: 'LDevice', id: 'p1-ld0', attributes: { inst: 'LD5' } },
				expected: {
					findByAttributes: 16,
					getRecord: 1,
					getRecords: 3,
					getTree: 1,
					findAncestors: 2,
					findAncestorsOfEach: 1,
				},
				// the base values as measured: 34 on the in-memory store (node), 41 on IndexedDB (chromium)
				recordsMovedAtMost: { inMemory: 34, indexedDb: 41 },
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		dev: { perf: true },
		act: async ({ source, testCase }) => {
			await createNamesOnlyAddress(source)
			const { calls, recordsMoved } = await costOfRename({ source, rename: testCase.rename })
			expect(calls).toEqual(testCase.expected)
			const { inMemory, indexedDb } = testCase.recordsMovedAtMost
			expect(recordsMoved).toBeLessThanOrEqual(ON_IN_MEMORY_STORE ? inMemory : indexedDb)
		},
	})
})

describe('a control block rename finds the address naming it by names alone by the calls it makes today', () => {
	type TestCase = SclTest.BaseXmlTestCase & { rename: Rename; expected: Cost['calls'] }

	const testCases: SclTest.TestCases<TestCase> = {
		'P4: gcb3 of LD0 renamed gcb9, a names-only GSE naming gcb3 -> the calls stay': {
			sourceXml: controlBlocks,
			rename: { tagName: 'GSEControl', id: 'p1-ld0-gcb3', attributes: { name: 'gcb9' } },
			expected: { findByAttributes: 5, getRecords: 2, getTree: 1, findAncestors: 2 },
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		dev: { perf: true },
		act: async ({ source, testCase }) => {
			await createNamesOnlyAddress(source)
			const { calls } = await costOfRename({ source, rename: testCase.rename })
			expect(calls).toEqual(testCase.expected)
		},
	})
})
