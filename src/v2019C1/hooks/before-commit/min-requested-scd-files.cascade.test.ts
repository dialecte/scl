import aPublisherAndASubscriber from './fixtures/a-publisher-and-a-subscriber-listing-no-scd.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const PROJECT_UUID = '11111111-2222-3333-4444-555555555555'

/** The entry an IED lists for this project's file, whatever its version. */
function stampOf(iedName: string): string {
	return `//default:IED[@name="${iedName}"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${PROJECT_UUID}"]`
}

/** The IED lists no entry for this project's file (the absence is read as a positive query: the list may not exist). */
function unstampedOf(iedName: string): string {
	return `//default:IED[@name="${iedName}"][not(.//default:MinRequestedSCDFile[@fileUuid="${PROJECT_UUID}"])]`
}

// P1 publishes to SUB1 (a-publisher-and-a-subscriber-listing-no-scd.xml). A write that lands in an IED only as a follow-up
// of the caller's own (a reference cleared, a name followed) leaves that IED stamped with the current SCD like a write
// of the caller's own would: the IED a follow-up reaches lists the project's file at the Header's version.
describe('tx - an IED a delete or a rename reaches as a follow-up is stamped with the current SCD', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'an ExtRef of the subscriber edited by its address: the subscriber stamped, the publisher not':
			{
				sourceXml: aPublisherAndASubscriber,
				write: async (tx) => {
					await tx.update({ tagName: 'ExtRef', id: 'sub1-in1' }, { attributes: { intAddr: 'In9' } })
				},
				expectedQueries: [stampOf('SUB1'), unstampedOf('P1')],
			},
		'an ExtRef of the subscriber edited by its description: nothing stamped': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtRef', id: 'sub1-in1' }, { attributes: { desc: 'a note' } })
			},
			expectedQueries: [unstampedOf('SUB1'), unstampedOf('P1')],
		},
		'a logical node of the publisher deleted, the subscriber naming it: the subscriber and the publisher stamped':
			{
				sourceXml: aPublisherAndASubscriber,
				write: async (tx) => {
					await tx.delete({ tagName: 'LN', id: 'p1-ptoc1' })
				},
				expectedQueries: [stampOf('SUB1'), stampOf('P1')],
			},
		'the control block of the publisher deleted, the subscriber naming it: the subscriber and the publisher stamped':
			{
				sourceXml: aPublisherAndASubscriber,
				write: async (tx) => {
					await tx.delete({ tagName: 'GSEControl', id: 'p1-gcb1' })
				},
				expectedQueries: [stampOf('SUB1'), stampOf('P1')],
			},
		'an FCDA of the publisher deleted: the publisher stamped, the subscriber not': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.delete({ tagName: 'FCDA', id: 'p1-ds1-ptoc1-op' })
			},
			expectedQueries: [stampOf('P1'), unstampedOf('SUB1')],
		},
		'the publisher deleted, the subscriber naming it: the subscriber stamped': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.delete({ tagName: 'IED', id: 'p1' })
			},
			expectedQueries: [stampOf('SUB1')],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(testCase.write)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
