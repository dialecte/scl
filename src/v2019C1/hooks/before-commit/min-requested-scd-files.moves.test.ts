import { stampOf, unstampedOf } from './__tests__/min-requested-scd-files.helpers'
import { planCommit } from './before-commit'
import twoDevices from './fixtures/a-publisher-with-a-second-logical-device-and-a-subscriber-listing-no-scd.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// P1 holds PTOC1 in LD1 and an empty LD2; SUB1 reads PTOC1 Op by an input. A move that the commit follows into the
// addresses of another IED's references is a real change of those addresses: that IED is stamped.
describe('tx - a move followed into the addresses of another IED stamps that IED', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the logical node PTOC1 moved to LD2: the input of the subscriber follows, the subscriber stamped':
			{
				sourceXml: twoDevices,
				write: async (tx) => {
					await tx.any.move({ tagName: 'LN', id: 'p1-ptoc1' } as Scl.Ref<Scl.ElementsOf>, {
						parent: { tagName: 'LDevice', id: 'p1-ld2' } as Scl.Ref<Scl.ElementsOf>,
					})
				},
				expectedQueries: ['//default:ExtRef[@ldInst="LD2"]', stampOf('SUB1')],
			},
		'a description of a logical node edited: nothing stamped': {
			sourceXml: twoDevices,
			write: async (tx) => {
				await tx.update({ tagName: 'LN', id: 'p1-ptoc2' }, { attributes: { desc: 'a note' } })
			},
			expectedQueries: [unstampedOf('SUB1'), unstampedOf('P1')],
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

// The plan of the commit stages the stamp among its own writes (what the preview lists and the commit applies, undone
// with the transaction).
describe('tx - the stamp is planned with the other writes of the commit', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
		/** The kinds of write the plan stages, in order, as `status tag`. */
		staged: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the publisher renamed: the plan stages the list and entry of the subscriber and the IED written back':
			{
				sourceXml: twoDevices,
				write: async (tx) => {
					await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
				},
				staged: ['created MinRequestedSCDFile', 'created MinRequestedSCDFiles', 'updated IED'],
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const plans = await source.transaction(async function planTwice(tx) {
			await testCase.write(tx)
			const planned = [await planCommit({ operations: tx.getStagedOperations(), query: tx })]
			return planned.map((plan) =>
				(plan.stagedBy.get('minRequestedScdFiles') ?? [])
					.map((operation) => {
						const record =
							operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
						return `${operation.status} ${record.tagName}`
					})
					.sort(),
			)
		})
		expect(plans[0]).toEqual([...testCase.staged].sort())
	}

	runSclTestCases.withoutExport({ testCases, act })
})
