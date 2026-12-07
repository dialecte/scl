import aFixIedWithAGooseAddress from './fixtures/a-fix-ied-with-a-goose-address.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

// a-fix-ied-with-a-goose-address.xml: BCU1 holds the fix right (no owner: this project's), its GSE and the GSE's
// address under its ConnectedAP on StationBus. A delete deep below that ConnectedAP stamps BCU1, as the ConnectedAP's
// IED: the stamp left out of BCU1 is listed by the preview, whether the transaction holds the records between the
// deleted one and the ConnectedAP or not.
describe('tx.cleanUp.commitPrune - the SCD stamp a delete deep below a ConnectedAP left out of a fix IED is listed', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
		kept: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// gse-mac sits two levels below bcu1-connected-ap (Address, GSE): the Address is held through its children-list
		// update, only the GSE is read
		"the MAC-Address of BCU1's GSE deleted (the Address and GSE stay) → BCU1 listed": {
			sourceXml: aFixIedWithAGooseAddress,
			write: async (tx) => {
				await tx.delete({ tagName: 'P', id: 'gse-mac' })
			},
			kept: ['minRequestedScdFiles IED bcu1 in IED BCU1 updated'],
		},
		// gse-address sits under the GSE, which the delete updates (its children): held by the transaction
		"the Address of BCU1's GSE deleted (the GSE stays) → BCU1 listed": {
			sourceXml: aFixIedWithAGooseAddress,
			write: async (tx) => {
				await tx.delete({ tagName: 'Address', id: 'gse-address' })
			},
			kept: ['minRequestedScdFiles IED bcu1 in IED BCU1 updated'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		let kept: string[] = []
		await source.transaction(async function preview(tx) {
			await testCase.write(tx)
			const preview = await tx.cleanUp.commitPrune()
			kept = preview.fixedKept.map(
				(write) =>
					`${write.step} ${write.record.tagName} ${write.record.id} in IED ${write.ied.name} ${write.status}`,
			)
		})
		expect(kept).toEqual(testCase.kept)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
