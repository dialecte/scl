import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import accessPointNamedByThreeSubscribers from './fixtures/access-point-named-by-three-subscribers.xml?raw'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe, expect } from 'vitest'

import { readRenamePreview } from '@/v2019C1/hooks/before-commit/fixed-ieds'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'
import { expectExportedQueries } from '@/v2019C1/test/expect-exported-queries'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The act of the cases: the steps, what the commit preview lists, then the cases' queries on the committed document. */
async function act(
	params: SclTest.ActParams<ControlBlockAddressTestCase>,
): Promise<SclTest.ActResult> {
	const result = await actSteps(params)
	await expectExportedQueries({ act: params })
	return result
}

/** A names-only ConnectedAP of P1 AP1 in the subnetwork w1. */
async function namesOnlyConnectedAp(tx: Scl.Transaction): Promise<void> {
	await tx.addChild(
		{ tagName: 'SubNetwork', id: 'w1' },
		{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
	)
}

// Pins what the commit preview lists for references a rename touched, green at the merge base: a reference naming the
// same element before the transaction and at its end is quiet; one naming several at the end is listed.
describe('the commit preview compares what a touched reference named before the transaction with what it names at the end', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4d: P1 renamed F while F holds it, then renamed back P1 -> nothing is listed, the ConnectedAP names the same IED':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					namesOnlyConnectedAp,
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'F' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
					},
				],
				notFollowed: [],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'F4e: gcb3 renamed gcb5 (the GSE follows), then that block deleted -> nothing is listed, the GSE carries the last name of the deleted block':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names gcb5, deleted with its block',
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.delete({ tagName: 'GSEControl', id: 'p1-ld0-gcb3' })
					},
				],
				notFollowed: [],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb5"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4g: F renamed P1, P1 renamed P9 (the ConnectedAP is left), P9 renamed back P1, F renamed back F -> nothing is listed, the ConnectedAP names the same IED':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					namesOnlyConnectedAp,
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'F' } })
					},
				],
				notFollowed: [],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4h: F renamed P1, then AP1 of P1 renamed AP7 (the ConnectedAP is left) -> the ConnectedAP is listed ied-name-shared, two IEDs named P1 at the end':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				allowInvalidOutput: {
					reason:
						'two IEDs named P1 are the state the renames leave, the case is what the preview lists then',
					violations: [{ check: 'uniqueness' }, { check: 'xsd' }],
				},
				steps: [
					namesOnlyConnectedAp,
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				notFollowed: ['ConnectedAP apName AP1 ied-name-shared'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

/** The transaction's methods the preview calls that read no record: left out of its reads. */
const NOT_READS = new Set(['getStagedOperations'])

// access-point-named-by-three-subscribers.xml: P1, P2, P3 and P5 each hold an LD0; P2's LD0 holds gcb1. No other element
// of the renamed record's scope, nor of its IED's, holds its names: the preview's gate stays closed and reads the
// holders of those names once, every LD0 climbed to its IED in one read of ancestors.
describe('the commit preview of a rename no other name crosses reads each holder once', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		/** The rename the preview reads, in the transaction. */
		rename: (tx: Scl.Transaction) => Promise<void>
		calls: Record<string, number>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'PR1: the LD0 of P2 renamed LD9, three other IEDs holding an LD0 -> nothing listed, three lookups and one climb':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				rename: async (tx) => {
					await tx.update({ tagName: 'LDevice', id: 'p2-ld' }, { attributes: { inst: 'LD9' } })
				},
				// the guard's rights, the holders of LD0 and LD9, the IEDs named P2; every holder climbed at once
				calls: { findByAttributes: 3, findAncestorsOfEach: 1 },
			},
		'PR2: gcb1 of the LD0 of P2 renamed gcb9, three other IEDs holding an LD0 -> nothing listed, four lookups and two climbs':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				rename: async (tx) => {
					await tx.update({ tagName: 'GSEControl', id: 'p2-gcb' }, { attributes: { name: 'gcb9' } })
				},
				// the guard's rights, the holders of gcb1 and gcb9, the IEDs named P2, the devices holding LD0; the block's
				// IED and device in one climb, every LD0 in one more
				calls: { findByAttributes: 4, findAncestorsOfEach: 2 },
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const read = await source.transaction(async function renameAndPreview(tx) {
				await testCase.rename(tx)
				const operations = [...tx.getStagedOperations()]
				const counting = countDocumentQueryReads(tx)
				const guard = createGuardReads(counting.query, { transaction: operations })
				const preview = await readRenamePreview(counting.query, { operations, guard })
				const calls: Record<string, number> = {}
				for (const { method } of counting.calls()) {
					if (!NOT_READS.has(method)) calls[method] = (calls[method] ?? 0) + 1
				}
				return { preview, calls }
			})
			expect(read).toEqual({ preview: { kept: [], notFollowed: [] }, calls: testCase.calls })
		},
	})
})
