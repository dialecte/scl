import {
	addAddressOfControlBlock,
	commitWithPreview,
	createControlBlock,
} from './__tests__/received-renamed-control-blocks-test-steps'
import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RenamedControlBlockTestCase } from './__tests__/received-renamed-control-blocks-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// A control block created in the transaction and renamed in it: its GSE, created in the same transaction by names or by
// cbUuid, takes the new name, the commit judges it as an address added, and nothing of the follow is left out.
describe('commit - a control block created in a received dataflow IED and renamed in the transaction carries its name to its GSE', () => {
	type TestCase = RenamedControlBlockTestCase & {
		/** The GSE is created by its cbUuid as well as by its names. */
		byUuid: boolean
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'R2: gcbN created in X with its GSE by names and renamed gcbM in one transaction -> committed, the GSE named gcbM and bound to the control block':
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				byUuid: false,
				write: async (tx) => {
					const controlBlock = await createControlBlock(tx)
					await addAddressOfControlBlock({ tx, byUuid: false })
					await tx.update(controlBlock, { attributes: { name: 'gcbM' } })
				},
				expectedQueries: [
					'//default:ConnectedAP[@iedName="X"][@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcbM"][@cbUuid="00000000-0000-4000-8000-00000000c0b1"]',
					'//default:GSEControl[@name="gcbM"][@uuid="00000000-0000-4000-8000-00000000c0b1"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcbN"]'],
			},
		'R3: gcbN created in X with its GSE by cbUuid and renamed gcbM in one transaction -> committed, the GSE named gcbM, no follow listed as left':
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				byUuid: true,
				write: async (tx) => {
					const controlBlock = await createControlBlock(tx)
					await addAddressOfControlBlock({ tx, byUuid: true })
					await tx.update(controlBlock, { attributes: { name: 'gcbM' } })
				},
				expectedQueries: [
					'//default:ConnectedAP[@iedName="X"][@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcbM"][@cbUuid="00000000-0000-4000-8000-00000000c0b1"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcbN"]'],
			},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { refused, kept } = await commitWithPreview({ source, testCase })
			expect(refused).toBeUndefined()
			expect(kept).toEqual([])
			return { assertOn: 'source' }
		},
	})
})
