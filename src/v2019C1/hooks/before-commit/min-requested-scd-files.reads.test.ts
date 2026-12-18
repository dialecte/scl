import { readsOf, totalReads } from './__tests__/min-requested-scd-files.reads.helpers'
import { beforeCommit } from './before-commit'
import aPublisherAnd5Subscribers from './fixtures/a-publisher-and-5-subscribers-listing-no-scd.xml?raw'
import aPublisherAnd41Subscribers from './fixtures/a-publisher-and-41-subscribers-listing-no-scd.xml?raw'
import aPublisherAndASubscriber from './fixtures/a-publisher-and-a-subscriber-listing-no-scd.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The most reads the stamp of a rename followed in many IEDs may cost, whatever their number: the Header, the climb, the sync. */
const MOST_READS_FOR_ANY_FOLLOWERS = 24

/** The most reads the commit may cost when 41 IEDs are deleted: the 88 the other steps make at base, and the stamp's own few. */
const MOST_READS_FOR_41_IED_DELETES = 120

/** The reads the commit makes over the staged operations of one transaction, counted. */
async function readsOfTheCommit(params: {
	source: Scl.Document
	write: (tx: Scl.Transaction) => Promise<void>
}): Promise<Record<string, number>> {
	return params.source.transaction(async function writeThenCount(tx) {
		await params.write(tx)
		const counted = countDocumentQueryReads(tx)
		await beforeCommit({ operations: tx.getStagedOperations(), query: counted.query })
		return readsOf({ calls: counted.calls() })
	})
}

// The commit reads the Header once when a write counts and not at all when none does.
describe('reads - the stamp step reads the Header only for a write that counts', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
		headerReads: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'a description edited: the Header not read': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtRef', id: 'sub1-in1' }, { attributes: { desc: 'a note' } })
			},
			headerReads: 0,
		},
		'an address edited, the hook stamping it: the Header read once': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtRef', id: 'sub1-in1' }, { attributes: { intAddr: 'In9' } })
			},
			headerReads: 1,
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const counts = await readsOfTheCommit({ source, write: testCase.write })
		expect(counts.header).toBe(testCase.headerReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IEDs a rename is followed in are found and synced in batches: the reads do not grow with their number.
describe('reads - the stamp of a rename followed in many IEDs costs a bounded number of reads', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		mostReads: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the publisher renamed, 5 subscribers following: the reads bounded': {
			sourceXml: aPublisherAnd5Subscribers,
			mostReads: MOST_READS_FOR_ANY_FOLLOWERS,
		},
		'the publisher renamed, 41 subscribers following: the reads bounded the same': {
			sourceXml: aPublisherAnd41Subscribers,
			mostReads: MOST_READS_FOR_ANY_FOLLOWERS,
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const counts = await readsOfTheCommit({
			source,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
			},
		})
		expect(totalReads({ counts })).toBeLessThanOrEqual(testCase.mostReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IEDs a created or deleted record is found in are climbed to in one batch too: the reads do not grow with the writes.
describe('reads - the stamp of many created or deleted records costs a bounded number of reads', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		mostReads: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'41 inputs created, one in each subscriber: the reads bounded': {
			sourceXml: aPublisherAnd41Subscribers,
			mostReads: MOST_READS_FOR_ANY_FOLLOWERS,
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const counts = await readsOfTheCommit({
			source,
			write: async (tx) => {
				for (const number of Array.from({ length: 41 }, (_, index) => index + 1)) {
					await tx.any.addChild(
						{ tagName: 'Inputs', id: `in-F${number}` } as Scl.Ref<Scl.ElementsOf>,
						{
							tagName: 'ExtRef',
							attributes: {
								intAddr: 'In9',
								iedName: 'P1',
								ldInst: 'LD1',
								lnClass: 'PTOC',
								lnInst: '1',
							},
						},
					)
				}
			},
		})
		expect(totalReads({ counts })).toBeLessThanOrEqual(testCase.mostReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The 41 subscriber IEDs deleted: the roots of the deletion are climbed from in one batch, the reads stay near the base.
describe('reads - the stamp of 41 deleted IEDs costs a bounded number of reads', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the 41 subscriber IEDs deleted: the publisher stamped once, the reads bounded': {
			sourceXml: aPublisherAnd41Subscribers,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const counts = await readsOfTheCommit({
			source,
			write: async (tx) => {
				for (const number of Array.from({ length: 41 }, (_, index) => index + 1)) {
					await tx.delete({ tagName: 'IED', id: `ied-F${number}` })
				}
			},
		})
		expect(totalReads({ counts })).toBeLessThanOrEqual(MOST_READS_FOR_41_IED_DELETES)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
