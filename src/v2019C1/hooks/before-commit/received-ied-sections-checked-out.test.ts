import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// received-ieds-in-substation-and-communication.xml: O holds the fix right with no owner: checked out to this project,
// not received. An IED the transaction updates is judged as it stood before: O handed to the project "OTHER" in the
// transaction is still this project's for it, so a new LN link to O is not refused. Writing O's own record is refused
// by the fix right (IED_FIXED_WRITTEN), the one refusal collected.
describe('tx.cleanUp.commitPrune - collecting, an IED is judged received as it stood before the transaction', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		// ied-o: fix right, no owner, before the transaction; o-ptrc1-uuid is its PTRC1, bound by no LNode yet
		"O given the owner OTHER, an LNode bound to O's PTRC1 created in B1 → only O's own write listed":
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				write: async (tx) => {
					await tx.update({ tagName: 'IED', id: 'ied-o' }, { attributes: { owner: 'OTHER' } })
					await tx.addChild(
						{ tagName: 'Bay', id: 'b1' },
						{
							tagName: 'LNode',
							attributes: {
								iedName: 'O',
								ldInst: 'LD0',
								prefix: '',
								lnClass: 'PTRC',
								lnInst: '1',
								lnUuid: 'o-ptrc1-uuid',
							},
						},
					)
				},
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<WriteTestCase>): Promise<void> {
		let listed: unknown[] = []
		let key: string | undefined
		try {
			await source.transaction(async function preview(tx) {
				await testCase.write(tx)
				const { refusals } = await tx.cleanUp.commitPrune({ collect: true })
				listed = refusals.map((refusal) => [
					refusal.key,
					'record' in refusal.meta ? refusal.meta.record : undefined,
				])
			})
		} catch (error) {
			key = toDialecteError(error)?.key
		}
		expect(key).toBe('IED_FIXED_WRITTEN')
		expect(listed).toEqual([['IED_FIXED_WRITTEN', { tagName: 'IED', id: 'ied-o' }]])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
