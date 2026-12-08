import unsubscribeCleanupOwner from './fixtures/unsubscribe/unsubscribe-cleanup-owner.xml?raw'
import receivedDataflow from './fixtures/unsubscribe/unsubscribe-cleanup-received-dataflow.xml?raw'
import unsubscribeReads2 from './fixtures/unsubscribe/unsubscribe-reads-2.xml?raw'
import unsubscribeReads50 from './fixtures/unsubscribe/unsubscribe-reads-50.xml?raw'
import { unsubscribe } from './unsubscribe'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { SclTest } from '@/v2019C1/test'

/** The store reads of one unsubscribe, the same whatever the number of control blocks and ExtRefs. */
const READS_OF_AN_UNSUBSCRIBE = 7

/**
 * The store reads of one unsubscribe whose cleanup reaches a data set of a received dataflow IED: those of the cleanup,
 * and the Header once, whatever the number of inputs ended.
 */
const READS_OF_A_RECEIVED_DATAFLOW_CLEANUP = 6

/** Contract: ending one subscription costs a fixed number of reads, whatever the control blocks and ExtRefs. */
describe('unsubscribe - a fixed number of reads', () => {
	type TestCase = SclTest.BaseXmlTestCase & { reads: number }

	const testCases: SclTest.TestCases<TestCase> = {
		// Two control blocks; the companion run ends the given ExtRef on the first.
		'2 control blocks of 1 ExtRef, one ended → the reads of an unsubscribe': {
			sourceXml: unsubscribeReads2,
			reads: READS_OF_AN_UNSUBSCRIBE,
		},
		// Fifty ExtRefs and an LN-precision registration keep companion and registration reads batched.
		'10 control blocks of 5 ExtRefs, one ended → the same reads': {
			sourceXml: unsubscribeReads50,
			reads: READS_OF_AN_UNSUBSCRIBE,
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const reads = source.transaction(async function countReads(tx) {
				const counting = countDocumentQueryReads(tx)
				await unsubscribe(counting.query, {
					extRefs: [{ tagName: 'ExtRef', id: 'ext-0-0' }],
				})
				return counting.calls().filter((call) => call.method.startsWith('get')).length
			})
			await expect(reads).resolves.toBe(testCase.reads)
		},
	})
})

// unsubscribe-cleanup-received-dataflow.xml: X, received from another project with the dataflow right, sends data sets
// read by this project's S and S2. The cleanup judges each data set's clients from the sections it reads once.
describe('unsubscribe - a received dataflow cleanup reads the project once', () => {
	type TestCase = SclTest.BaseXmlTestCase & { extRefs: string[] }

	const testCases: SclTest.TestCases<TestCase> = {
		// S's input on DS_OWN's entry a
		"one input on a received dataflow IED's data set ended → the reads of the cleanup and the Header":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-own-a'],
			},
		// S's inputs on DS_OWN, DS_MIXED and DS_LOG: three data sets judged
		'three inputs on three of its data sets ended → the same reads': {
			sourceXml: receivedDataflow,
			extRefs: ['ext-s-own-a', 'ext-s-mixed-a', 'ext-s-log-a'],
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const reads = source.transaction(async function countReads(tx) {
				const counting = countDocumentQueryReads(tx)
				await unsubscribe(counting.query, {
					extRefs: testCase.extRefs.map((id) => ({ tagName: 'ExtRef' as const, id })),
					cleanup: 'unused-data',
				})
				const calls = counting.calls()
				return {
					gets: calls.filter((call) => call.method.startsWith('get')).length,
					headers: calls.filter((call) => call.args[0] === 'Header').length,
				}
			})
			await expect(reads).resolves.toEqual({
				gets: READS_OF_A_RECEIVED_DATAFLOW_CLEANUP,
				headers: 1,
			})
		},
	})
})

// A cleanup judges a received dataflow IED only when an IED in reach has the dataflow right and names an owner: else
// the Header, which tells whose an owner is, is not read.
describe('unsubscribe - a cleanup with no dataflow owner in reach reads no Header', () => {
	type TestCase = SclTest.BaseXmlTestCase & { extRef: string }

	const testCases: SclTest.TestCases<TestCase> = {
		// unsubscribe-reads-2.xml: the first control block's ExtRef ended, its publisher a full IED
		'one input on a full IED ended with cleanup → no Header read': {
			sourceXml: unsubscribeReads2,
			extRef: 'ext-0-0',
		},
		// unsubscribe-cleanup-owner.xml: S's input on P-no-owner, which has the dataflow right and names no owner
		'one input on a dataflow IED naming no owner ended with cleanup → no Header read': {
			sourceXml: unsubscribeCleanupOwner,
			extRef: 'ext-no-owner',
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const headerReads = source.transaction(async function countHeaderReads(tx) {
				const counting = countDocumentQueryReads(tx)
				await unsubscribe(counting.query, {
					extRefs: [{ tagName: 'ExtRef', id: testCase.extRef }],
					cleanup: 'unused-data',
				})
				return counting.calls().filter((call) => call.args[0] === 'Header').length
			})
			await expect(headerReads).resolves.toBe(0)
		},
	})
})
