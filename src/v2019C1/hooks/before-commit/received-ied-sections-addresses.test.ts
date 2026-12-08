import { expectCommitted, expectRefusedAs } from './__tests__/received-dataflow-ieds-test-steps'
import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SectionRefusedTestCase } from './__tests__/received-ied-sections-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: receivedIedsInSubstationAndCommunication }

/** A GSE or SMV for a control block of LD0, with its multicast address, added under a ConnectedAP. */
async function addControlBlockAddress(params: {
	tx: Scl.Transaction
	connectedAp: string
	tagName: 'GSE' | 'SMV'
	cbName: string
}): Promise<void> {
	const { tx, connectedAp, tagName, cbName } = params
	const address = await tx.addChild(
		{ tagName: 'ConnectedAP', id: connectedAp },
		{ tagName, attributes: { ldInst: 'LD0', cbName } },
	)
	const multicast = await tx.addChild(address, { tagName: 'Address' })
	await tx.addChild(multicast, {
		tagName: 'P',
		attributes: { type: 'MAC-Address' },
		value: '01-0C-CD-01-00-09',
	})
	await tx.addChild(multicast, { tagName: 'P', attributes: { type: 'APPID' }, value: '0009' })
}

// received-ieds-in-substation-and-communication.xml: this project is "OWN"; F (fix) and X (dataflow) are received from
// the project "OTHER". Their addresses are the other project's: a ConnectedAP naming one of them (by its iedName, or by
// its apUuid naming one of their access points) is never created, edited or deleted, nor anything under it. The one
// address this project adds is the GSE or SMV of a control block of X that has none yet, under the ConnectedAP of the
// access point serving that control block's logical device. The commit refuses any other write
// (RECEIVED_IED_ADDRESS_WRITTEN), naming the IED and the record.
describe("commit - a write of a received IED's addresses is refused", () => {
	const testCases: SclTest.TestCases<SectionRefusedTestCase> = {
		'a ConnectedAP for F created in a new SubNetwork W2 → refused on the ConnectedAP, F': {
			...FIXTURE,
			write: async (tx) => {
				const subNetwork = await tx.addChild(
					{ tagName: 'Communication', id: 'communication' },
					{ tagName: 'SubNetwork', attributes: { name: 'W2' } },
				)
				await tx.addChild(subNetwork, {
					tagName: 'ConnectedAP',
					attributes: { iedName: 'F', apName: 'AP1' },
				})
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'F',
			record: { tagName: 'ConnectedAP' },
			unexpectedQueries: ['//default:SubNetwork[@name="W2"]'],
		},
		"the IP of X's address changed → refused on the P, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'P', id: 'p-x-ip' }, { value: '10.0.0.9' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'P', id: 'p-x-ip' },
			expectedQueries: [
				'//default:ConnectedAP[@iedName="X"]/default:Address/default:P[.="10.0.0.2"]',
			],
		},
		"X's GSE of gcb-x deleted → refused on the GSE, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'GSE', id: 'gse-x' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'GSE', id: 'gse-x' },
			expectedQueries: ['//default:ConnectedAP[@iedName="X"]/default:GSE[@cbName="gcb-x"]'],
		},
		"the MAC-Address of X's GSE of gcb-x changed → refused on the P, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'P', id: 'p-gse-x-mac' }, { value: '01-0C-CD-01-00-07' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'P', id: 'p-gse-x-mac' },
			expectedQueries: ['//default:GSE[@cbName="gcb-x"]//default:P[.="01-0C-CD-01-00-01"]'],
		},
		"a GSE added under F's ConnectedAP (F holds the fix right) → refused on the GSE, F": {
			...FIXTURE,
			write: async (tx) => {
				await addControlBlockAddress({ tx, connectedAp: 'cap-f', tagName: 'GSE', cbName: 'gcb-f' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'F',
			record: { tagName: 'GSE' },
			unexpectedQueries: ['//default:ConnectedAP[@iedName="F"]/default:GSE'],
		},
		"a GSE for gcb-x2 added under X's AP2, LD0 being served by AP1 → refused on the GSE, X": {
			...FIXTURE,
			write: async (tx) => {
				await addControlBlockAddress({
					tx,
					connectedAp: 'cap-x-ap2',
					tagName: 'GSE',
					cbName: 'gcb-x2',
				})
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'GSE' },
			unexpectedQueries: ['//default:GSE[@cbName="gcb-x2"]'],
		},
		"a second GSE for gcb-x added under X's AP1, gcb-x already addressed → refused on the GSE, X": {
			...FIXTURE,
			write: async (tx) => {
				await addControlBlockAddress({ tx, connectedAp: 'cap-x', tagName: 'GSE', cbName: 'gcb-x' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'GSE' },
			unexpectedQueries: ['//default:GSE[@cbName="gcb-x"][2]', '//default:P[.="0009"]'],
		},
		"a GSE for a control block X does not have added under X's AP1 → refused on the GSE, X": {
			...FIXTURE,
			write: async (tx) => {
				await addControlBlockAddress({
					tx,
					connectedAp: 'cap-x',
					tagName: 'GSE',
					cbName: 'gcb-none',
				})
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'GSE' },
			unexpectedQueries: ['//default:GSE[@cbName="gcb-none"]'],
		},
		"an SMV for gcb-x2 (a GOOSE control block) added under X's AP1 → refused on the SMV, X": {
			...FIXTURE,
			write: async (tx) => {
				await addControlBlockAddress({ tx, connectedAp: 'cap-x', tagName: 'SMV', cbName: 'gcb-x2' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'SMV' },
			unexpectedQueries: ['//default:SMV'],
		},
		"X's ConnectedAP of AP2 deleted → refused on the ConnectedAP, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'ConnectedAP', id: 'cap-x-ap2' })
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'ConnectedAP', id: 'cap-x-ap2' },
			expectedQueries: ['//default:ConnectedAP[@iedName="X"][@apName="AP2"]'],
		},
		"X's ConnectedAP of AP2 rebound to S's AP1 → refused on the ConnectedAP, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'ConnectedAP', id: 'cap-x-ap2' },
					{ attributes: { iedName: 'S', apName: 'AP1', apUuid: undefined } },
				)
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'ConnectedAP', id: 'cap-x-ap2' },
			expectedQueries: ['//default:ConnectedAP[@iedName="X"][@apName="AP2"]'],
		},
		"S's ConnectedAP given the apUuid of X's AP2 → refused on the ConnectedAP, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'ConnectedAP', id: 'cap-s' },
					{ attributes: { apUuid: 'x-ap2-uuid' } },
				)
			},
			key: 'RECEIVED_IED_ADDRESS_WRITTEN',
			ied: 'X',
			record: { tagName: 'ConnectedAP', id: 'cap-s' },
			unexpectedQueries: ['//default:ConnectedAP[@iedName="S"][@apUuid="x-ap2-uuid"]'],
		},
	}

	runSclTestCases.withExport<SectionRefusedTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { write, key, ied, record } = testCase
			return await expectRefusedAs({ source, write, seen: { key, ied, record } })
		},
	})
})

// What this project adds to the communication section of its own: a GSE or SMV of a received dataflow IED's control
// block with no address yet, whoever created that control block and whenever; its own IEDs' ConnectedAPs; new
// SubNetworks. A received IED leaving its right in the transaction is not guarded any more.
describe('commit - the addresses this project adds are written', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"a GOOSE control block created in X and its GSE added under X's AP1 → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'LN0', id: 'ln0-x' },
					{
						tagName: 'GSEControl',
						attributes: { name: 'gcb-x3', appID: 'gcb-x3', confRev: '1', datSet: 'DS1' },
					},
				)
				await addControlBlockAddress({ tx, connectedAp: 'cap-x', tagName: 'GSE', cbName: 'gcb-x3' })
			},
			expectedQueries: [
				'//default:GSEControl[@name="gcb-x3"]',
				'//default:ConnectedAP[@iedName="X"][@apName="AP1"]/default:GSE[@cbName="gcb-x3"]/default:Address/default:P[@type="APPID"]',
			],
		},
		"a sampled value control block created in X and its SMV added under X's AP1 → committed": {
			...FIXTURE,
			write: async (tx) => {
				const control = await tx.addChild(
					{ tagName: 'LN0', id: 'ln0-x' },
					{
						tagName: 'SampledValueControl',
						attributes: {
							name: 'svc-x',
							smvID: 'svc-x',
							smpRate: '80',
							nofASDU: '1',
							confRev: '1',
							datSet: 'DS1',
						},
					},
				)
				await tx.addChild(control, { tagName: 'SmvOpts' })
				await addControlBlockAddress({ tx, connectedAp: 'cap-x', tagName: 'SMV', cbName: 'svc-x' })
			},
			expectedQueries: [
				'//default:SampledValueControl[@name="svc-x"]',
				'//default:ConnectedAP[@iedName="X"][@apName="AP1"]/default:SMV[@cbName="svc-x"]',
			],
		},
		"a GSE for gcb-x2 (stored with no address) added under X's AP1 → committed": {
			...FIXTURE,
			write: async (tx) => {
				await addControlBlockAddress({ tx, connectedAp: 'cap-x', tagName: 'GSE', cbName: 'gcb-x2' })
			},
			expectedQueries: [
				'//default:ConnectedAP[@iedName="X"][@apName="AP1"]/default:GSE[@cbName="gcb-x2"]/default:Address/default:P[.="0009"]',
			],
		},
		"S's ConnectedAP given an address, and a new SubNetwork W2 holding S's AP1 → committed": {
			...FIXTURE,
			write: async (tx) => {
				const address = await tx.addChild(
					{ tagName: 'ConnectedAP', id: 'cap-s' },
					{ tagName: 'Address' },
				)
				await tx.addChild(address, { tagName: 'P', attributes: { type: 'IP' }, value: '10.0.0.3' })
				const subNetwork = await tx.addChild(
					{ tagName: 'Communication', id: 'communication' },
					{ tagName: 'SubNetwork', attributes: { name: 'W2' } },
				)
				await tx.addChild(subNetwork, {
					tagName: 'ConnectedAP',
					attributes: { iedName: 'S', apName: 'AP1' },
				})
			},
			expectedQueries: [
				'//default:ConnectedAP[@iedName="S"]/default:Address/default:P[.="10.0.0.3"]',
				'//default:SubNetwork[@name="W2"]/default:ConnectedAP[@iedName="S"]',
			],
		},
		"X's right set to full, then its IP changed → committed, X no longer guarded": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-x' }, { attributes: { engRight: 'full' } })
				await tx.update({ tagName: 'P', id: 'p-x-ip' }, { value: '10.0.0.9' })
			},
			expectedQueries: [
				'//default:ConnectedAP[@iedName="X"]/default:Address/default:P[.="10.0.0.9"]',
			],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({ testCases, act: expectCommitted })
})
