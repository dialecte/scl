import { createGuardReads } from './guard-reads'

import { toRawRecord } from '@dialecte/core/helpers'
import { describe, expect } from 'vitest'

import aReceivedDataflowSubscriber from '@/v2019C1/hooks/before-commit/fixtures/a-received-dataflow-subscriber.xml?raw'
import { runSclTestCases } from '@/v2019C1/test'

import type { DataflowWriteVerdict } from './dataflow-writes.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const ROLLED_BACK = 'rolled back after the judge read'

// a-received-dataflow-subscriber.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". X's DS_BIG holds 4 entries, past its maxAttributes 3. A batch judged on its own (a commit step's, a
// cascade's) need not carry the transaction's earlier writes: the entries are counted as the data set stood before the
// transaction, not as the reader stands.
describe('dataflow write judge - a data set past maxAttributes is counted as it stood before the transaction', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'an entry of DS_BIG deleted in the transaction, judged on a batch of that delete alone → over the capability':
			{
				sourceXml: aReceivedDataflowSubscriber,
				// the transaction rolls back: DS_BIG keeps its 4 entries
				expectedQueries: [
					'//default:DataSet[@name="DS_BIG"]/default:FCDA[@daName="stVal"][@lnClass="LLN0"]',
				],
			},
	}

	runSclTestCases.withExport({
		testCases,
		act: async ({ source }) => {
			let verdict: DataflowWriteVerdict | undefined
			const run = source.transaction(async function deleteAndJudge(tx) {
				const [entry] = await tx.getRecords<Scl.ElementsOf>([{ tagName: 'FCDA', id: 'fcda-big-a' }])
				if (!entry) throw new Error('fcda-big-a is in the fixture')
				const oldRecord = toRawRecord(entry) as Scl.RawRecord<Scl.ElementsOf>
				await tx.delete({ tagName: 'FCDA', id: 'fcda-big-a' })
				// the reader now holds 3 entries in DS_BIG; the batch carries the delete alone
				const operation: Scl.Operation = { status: 'deleted', oldRecord, newRecord: undefined }
				verdict = await createGuardReads(tx).judge()({
					operation,
					ied: { tagName: 'IED', id: 'ied-x', name: 'X' },
					batch: [operation],
				})
				throw new Error(ROLLED_BACK)
			})
			await expect(run).rejects.toThrow(ROLLED_BACK)
			expect(verdict).toBe('over-capability')
			return { assertOn: 'source' }
		},
	})
})
