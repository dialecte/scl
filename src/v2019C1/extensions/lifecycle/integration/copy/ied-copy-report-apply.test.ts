import { applyCopy, reportCopy } from './copy-helpers'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { iedCopyOf, iedNamed, reportNodes, warningsOf } from './ied-copy-helpers'
import { readsOfCopyApply, readsOfCopyReport, subtreeReads } from './ied-copy-reads'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P2 is on N1 and N2 (two connections, one GSE, one SMV); P7 has the dataflow engineering right and
// an owner other than the project; P8 has the fixed right.

const CONNECTION_TAGS = ['ConnectedAP', 'GSE', 'SMV'] as const

// The report of a copy lists what the apply writes: the connections it adds, in the nodes of its groups, are those the
// apply adds.
describe('ied copy - the report as the apply writes', () => {
	type ParityCase = SclTest.BaseXmlTestCase & {
		expected: { reported: number[]; written: number[] }
	}

	const testCases: SclTest.TestCases<ParityCase> = {
		// P2 is on two subnetworks
		'P2 beside itself → the connections, GSE and SMV the report adds are those the apply writes': {
			sourceXml: iedsXml,
			expected: { reported: [2, 1, 1], written: [2, 1, 1] },
		},
	}

	async function countTags(source: Scl.Document): Promise<Record<string, number>> {
		const counts = await Promise.all(
			CONNECTION_TAGS.map(
				async (tag) => [tag, (await source.query.getRecordsByTagName(tag)).length] as const,
			),
		)
		return Object.fromEntries(counts)
	}

	async function act({ testCase, source }: SclTest.ActParams<ParityCase>): Promise<void> {
		const copy = iedCopyOf('p2')
		const before = await countTags(source)
		const compared = reportCopy({ document: source, copy }).then(async function thenApply(report) {
			const reported = reportNodes(report).filter((node) => node.change === 'added')
			await applyCopy({ document: source, copy })
			const after = await countTags(source)
			return {
				reported: CONNECTION_TAGS.map(
					(tag) => reported.filter((node) => node.tagName === tag).length,
				),
				written: CONNECTION_TAGS.map((tag) => after[tag] - before[tag]),
			}
		})
		await expect(compared).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The addresses a copy leaves out are told, one warning per holder, naming it.
describe('ied copy - the addresses left out, reported', () => {
	type AddressCase = SclTest.BaseXmlTestCase & { expected: string[] }

	const testCases: SclTest.TestCases<AddressCase> = {
		// P2 has an address under each of its two connections, its GSE and its SMV
		'P2 beside itself → address-not-carried for each of its two ConnectedAP, its GSE and its SMV': {
			sourceXml: iedsXml,
			expected: ['ConnectedAP', 'ConnectedAP', 'GSE', 'SMV'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<AddressCase>): Promise<void> {
		const holders = reportCopy({ document: source, copy: iedCopyOf('p2') }).then((report) =>
			warningsOf({ report, code: 'address-not-carried' })
				.map((warning) => warning.source.tagName)
				.sort(),
		)
		await expect(holders).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// P2 is read as a subtree twice by the report and twice by the apply, and no more: the IED section read, and the
// `findDescendants` of `planReferences` in reference-closure.
describe('ied copy - the reads of the copied IED, reported', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { expected: number }> = {
		// P2 is the largest IED of the document
		'P2 beside itself → the report reads P2’s subtree twice: the IED section, the reference closure':
			{
				sourceXml: iedsXml,
				expected: 2,
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase & { expected: number }>): Promise<void> {
		const reads = readsOfCopyReport({ source, copy: iedCopyOf('p2') }).then((calls) =>
			subtreeReads({ calls, id: 'p2' }),
		)
		await expect(reads).resolves.toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('ied copy - the reads of the copied IED, applied', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { expected: number }> = {
		// P2 is the largest IED of the document
		'P2 beside itself → the apply reads P2’s subtree twice: the IED section, the reference closure':
			{
				sourceXml: iedsXml,
				expected: 2,
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase & { expected: number }>): Promise<void> {
		const reads = readsOfCopyApply({ source, copy: iedCopyOf('p2') }).then((calls) =>
			subtreeReads({ calls, id: 'p2' }),
		)
		await expect(reads).resolves.toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The copy is the project's own IED: no change of an IED is marked as someone's, and the other IEDs' impacts say nothing.
describe('ied copy - no ownership marks, no other IED impacts', () => {
	type MarksCase = SclTest.BaseXmlTestCase & {
		expected: { instances: number; marked: number; impacts: unknown[] }
	}

	const testCases: SclTest.TestCases<MarksCase> = {
		// P2 beside itself
		'P2 beside itself → one instance, no node carrying an ownership mark, no impact on another IED':
			{
				sourceXml: iedsXml,
				expected: { instances: 1, marked: 0, impacts: [] },
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<MarksCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: iedCopyOf('p2') }).then(
			function summarize(report) {
				return {
					instances: report.instances.length,
					marked: reportNodes(report).filter((node) => node.ownership).length,
					impacts: report.otherIedImpacts ?? [],
				}
			},
		)
		await expect(reported).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An IED received from another project, copied, becomes the project's own: written without the fixed or dataflow right
// or the foreign owner; the original stays as it is.
describe('ied copy - a received IED taken as the project’s own', () => {
	type ReceivedCase = SclTest.BaseXmlTestCase & { iedId: string }

	const testCases: SclTest.TestCases<ReceivedCase> = {
		// P7 has the dataflow right and a foreign owner
		'P7 (dataflow right, foreign owner) beside itself → P7_1 written with neither, P7 unchanged': {
			sourceXml: iedsXml,
			iedId: 'p7',
			expectedQueries: [
				`${iedNamed('P7_1')}[not(@engRight)][not(@owner)]`,
				`${iedNamed('P7')}[@engRight="dataflow"][@owner="another-project"]`,
			],
		},
		// P8 has the fixed right
		'P8 (fixed right) beside itself → P8_1 written without it, P8 unchanged': {
			sourceXml: iedsXml,
			iedId: 'p8',
			expectedQueries: [
				`${iedNamed('P8_1')}[not(@engRight)]`,
				`${iedNamed('P8')}[@engRight="fix"]`,
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<ReceivedCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: iedCopyOf(testCase.iedId) })).resolves.toBe(
			'committed',
		)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('ied copy - a received IED, reported', () => {
	type WarnedCase = SclTest.BaseXmlTestCase & { iedId: string; expected: string[] }

	const testCases: SclTest.TestCases<WarnedCase> = {
		// P7 has the dataflow right and a foreign owner
		'P7 beside itself → the warning ied-ownership-taken names the right and the owner': {
			sourceXml: iedsXml,
			iedId: 'p7',
			expected: ['dataflow another-project'],
		},
		// P8 has the fixed right
		'P8 beside itself → the warning ied-ownership-taken names the right': {
			sourceXml: iedsXml,
			iedId: 'p8',
			expected: ['fix undefined'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<WarnedCase>): Promise<void> {
		const warned = reportCopy({ document: source, copy: iedCopyOf(testCase.iedId) }).then(
			(report) =>
				warningsOf({ report, code: 'ied-ownership-taken' }).map(
					(warning) => `${warning.engRight} ${warning.owner}`,
				),
		)
		await expect(warned).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
