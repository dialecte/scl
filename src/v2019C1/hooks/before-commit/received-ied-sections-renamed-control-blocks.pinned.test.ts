import {
	addAddressOfControlBlock,
	commitWithPreview,
	createControlBlock,
	storedControlBlockN,
} from './__tests__/received-renamed-control-blocks-test-steps'
import aFixIedWithAGooseAddress from './fixtures/a-fix-ied-with-a-goose-address.xml?raw'
import aReceivedFixIedWithAGooseAddress from './fixtures/a-received-fix-ied-with-a-goose-address.xml?raw'
import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	RefusedAndListedTestCase,
	RefusedTestCase,
} from './__tests__/received-renamed-control-blocks-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// received-ieds-in-substation-and-communication.xml: F (fix) and X (dataflow) belong to the project "OTHER". X's LD0
// sends gcb-x, addressed by gse-x under cap-x, and gcb-x2 with no address. A control block of X that is there already is
// no dataflow action to rename: the rename is refused, and the follow it would have written on its address is left out
// and listed.
describe('commit - the rename of a control block of a received dataflow IED is refused, its address follow listed', () => {
	const testCases: SclTest.TestCases<RefusedAndListedTestCase> = {
		'R1: the GSEControl gcb-x of X renamed gcb-y -> refused IED_DATAFLOW_WRITTEN, gse-x unchanged and listed as left by the rename':
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				write: async (tx) => {
					await tx.update({ tagName: 'GSEControl', id: 'gcb-x' }, { attributes: { name: 'gcb-y' } })
				},
				seen: {
					key: 'IED_DATAFLOW_WRITTEN',
					reason: 'not-a-dataflow-action',
					record: { tagName: 'GSEControl', id: 'gcb-x' },
				},
				keptByRenames: ['gse-x'],
				expectedQueries: [
					'//default:GSEControl[@name="gcb-x"]',
					'//default:ConnectedAP[@iedName="X"]/default:GSE[@cbName="gcb-x"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb-y"]'],
			},
		// a-received-fix-ied-with-a-goose-address.xml: BCU1 holds the fix right and belongs to the project "OTHER"
		'R6: the GSEControl PositionGoose of a received fix IED renamed -> refused IED_FIXED_WRITTEN, the GSE unchanged and listed as left by the rename':
			{
				sourceXml: aReceivedFixIedWithAGooseAddress,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'GSEControl', id: 'position-goose' },
						{ attributes: { name: 'PositionGoose2' } },
					)
				},
				seen: {
					key: 'IED_FIXED_WRITTEN',
					record: { tagName: 'GSEControl', id: 'position-goose' },
				},
				keptByRenames: ['gse'],
				expectedQueries: [
					'//default:GSEControl[@name="PositionGoose"]',
					'//default:ConnectedAP[@iedName="BCU1"]/default:GSE[@cbName="PositionGoose"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="PositionGoose2"]'],
			},
	}

	runSclTestCases.withExport<RefusedAndListedTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { refused, kept } = await commitWithPreview({ source, testCase })
			expect(refused).toMatchObject(testCase.seen)
			expect(kept).toEqual(testCase.keptByRenames)
			return { assertOn: 'source' }
		},
	})
})

// X (dataflow, received): a control block the importer created, whenever, is no dataflow action to rename once committed;
// in the transaction that creates it, it may be renamed, and the address created for it must say the new name or be
// refused as an address added. An own fix IED is renamed by nobody.
describe('commit - the rename of a control block that the received IED rules do not allow is refused', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		'R4: gcbN created in X with its GSE by names and renamed gcb-x (another address names gcb-x) in one transaction -> refused RECEIVED_IED_ADDRESS_WRITTEN on the created GSE':
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				write: async (tx) => {
					const controlBlock = await createControlBlock(tx)
					await addAddressOfControlBlock({ tx, byUuid: false })
					await tx.update(controlBlock, { attributes: { name: 'gcb-x' } })
				},
				seen: {
					key: 'RECEIVED_IED_ADDRESS_WRITTEN',
					ied: 'X',
					record: { tagName: 'GSE' },
				},
				unexpectedQueries: ['//default:GSE[@cbName="gcb-x"][2]', '//default:GSE[@cbName="gcbN"]'],
			},
		'R5: gcbN created in X with its GSE and committed in a first transaction, then renamed gcbM -> refused IED_DATAFLOW_WRITTEN on gcbN, the GSE unchanged':
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				setup: [
					async (tx) => {
						await createControlBlock(tx)
						await addAddressOfControlBlock({ tx, byUuid: false })
					},
				],
				write: async (tx) => {
					const controlBlock = await storedControlBlockN(tx)
					await tx.update(controlBlock, { attributes: { name: 'gcbM' } })
				},
				seen: {
					key: 'IED_DATAFLOW_WRITTEN',
					reason: 'not-a-dataflow-action',
					record: { tagName: 'GSEControl' },
				},
				expectedQueries: ['//default:GSEControl[@name="gcbN"]', '//default:GSE[@cbName="gcbN"]'],
				unexpectedQueries: ['//default:GSE[@cbName="gcbM"]'],
			},
		// the access point AP2 of X, connected by cap-x-ap2: renaming it is no dataflow action, and the ConnectedAP naming it
		// does not follow
		'R8: the AccessPoint AP2 of X renamed AP7 -> refused IED_DATAFLOW_WRITTEN, the ConnectedAP of X AP2 unchanged':
			{
				sourceXml: receivedIedsInSubstationAndCommunication,
				write: async (tx) => {
					await tx.update({ tagName: 'AccessPoint', id: 'ap2-x' }, { attributes: { name: 'AP7' } })
				},
				seen: {
					key: 'IED_DATAFLOW_WRITTEN',
					reason: 'not-a-dataflow-action',
					record: { tagName: 'AccessPoint', id: 'ap2-x' },
				},
				expectedQueries: [
					'//default:AccessPoint[@name="AP2"]',
					'//default:ConnectedAP[@iedName="X"][@apName="AP2"]',
				],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
		// a-fix-ied-with-a-goose-address.xml: BCU1 holds the fix right with no owner: this project's own fix IED
		'R7: the GSEControl PositionGoose of an own fix IED renamed -> refused IED_FIXED_WRITTEN, the GSE unchanged':
			{
				sourceXml: aFixIedWithAGooseAddress,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'GSEControl', id: 'position-goose' },
						{ attributes: { name: 'PositionGoose2' } },
					)
				},
				seen: {
					key: 'IED_FIXED_WRITTEN',
					record: { tagName: 'GSEControl', id: 'position-goose' },
				},
				expectedQueries: [
					'//default:GSEControl[@name="PositionGoose"]',
					'//default:ConnectedAP[@iedName="BCU1"]/default:GSE[@cbName="PositionGoose"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="PositionGoose2"]'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { refused } = await commitWithPreview({ source, testCase })
			expect(refused).toMatchObject(testCase.seen)
			return { assertOn: 'source' }
		},
	})
})
