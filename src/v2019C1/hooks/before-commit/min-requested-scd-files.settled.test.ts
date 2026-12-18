import { stampOf } from './__tests__/min-requested-scd-files.helpers'
import privateSourceFiles from './fixtures/a-publisher-and-a-subscriber-holding-private-source-files.xml?raw'
import otherProject from './fixtures/a-publisher-and-a-subscriber-listing-another-project.xml?raw'
import thisProject from './fixtures/a-publisher-and-a-subscriber-listing-this-project.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const OTHER_PROJECT_UUID = '99999999-0000-4000-8000-000000000001'

// P1 publishes to SUB1. A logical node of P1 deleted reaches SUB1 as a follow-up (its registration goes), which stamps
// SUB1 unless the transaction itself settled SUB1's list for this project's file. Only an entry of this project's file
// settles it: an entry of another project's file, edited or deleted beside, leaves SUB1 to be stamped.
describe('tx - the stamp leaves alone an IED whose list for this project the transaction settled', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
	}

	async function deletesTheLogicalNode(tx: Scl.Transaction): Promise<void> {
		await tx.delete({ tagName: 'LN', id: 'p1-ptoc1' })
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'an entry of another project edited beside the delete: the subscriber stamped, the other entry kept':
			{
				sourceXml: otherProject,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'MinRequestedSCDFile', id: 'sub1-other-entry' },
						{ attributes: { version: '3' } },
					)
					await deletesTheLogicalNode(tx)
				},
				expectedQueries: [
					stampOf('SUB1'),
					`//default:MinRequestedSCDFile[@fileUuid="${OTHER_PROJECT_UUID}"][@version="3"]`,
				],
			},
		'the entry of this project edited by hand beside the delete: the version written by hand is kept':
			{
				sourceXml: thisProject,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'MinRequestedSCDFile', id: 'sub1-own-entry' },
						{ attributes: { version: '7' } },
					)
					await deletesTheLogicalNode(tx)
				},
				expectedQueries: [
					'//default:IED[@name="SUB1"]//default:MinRequestedSCDFile[@version="7"][@revision="B"]',
				],
			},
		'a list holding only the entry of another project deleted beside the delete: the subscriber stamped':
			{
				sourceXml: otherProject,
				write: async (tx) => {
					await tx.delete({ tagName: 'MinRequestedSCDFiles', id: 'sub1-list' })
					await deletesTheLogicalNode(tx)
				},
				expectedQueries: [stampOf('SUB1')],
			},
		'a Private of the subscriber deleted beside the delete: the subscriber stamped, its list not naming the Private':
			{
				sourceXml: privateSourceFiles,
				write: async (tx) => {
					await tx.delete({ tagName: 'Private', id: 'sub1-private' })
					await deletesTheLogicalNode(tx)
				},
				expectedQueries: [stampOf('SUB1'), '//default:IED[@name="SUB1"][not(default:Private)]'],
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
