import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: controlBlocksAndTheirAddresses }

// The renames of a control block the follow of a names-only address must leave as they are: the address of another IED
// or another logical device, the addresses bound by cbUuid (written once), a control block no address names.
describe('the rename of a control block leaves the addresses that do not name it as they are', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'F7: a names-only GSE of LD0 gcb3 under P2, the GSEControl gcb3 of P1 renamed gcb9 -> the GSE of P2 stays on gcb3':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p2-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P2"][@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcb3"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]'],
			},
		'F8: the GSEControl gcb1 of LD0 renamed gcb9 -> the GSE of LD0 bound to it follows, the GSE of LD1 gcb1 stays':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				expectedQueries: [
					'//default:GSE[@ldInst="LD0"][@cbName="gcb9"][@cbUuid="p1-ld0-gcb1-uuid"]',
					'//default:GSE[@ldInst="LD1"][@cbName="gcb1"][@cbUuid="p1-ld1-gcb1-uuid"]',
				],
				unexpectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb1"]'],
			},
		'F9: the GSEControl gcb3 renamed gcb9, no address naming it -> committed, no address written, nothing listed in notFollowed':
			{
				...FIXTURE,
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				expectedQueries: ['//default:GSEControl[@name="gcb9"]', '//default:GSE[@cbName="gcb1"]'],
				unexpectedQueries: ['//default:GSE[@cbName="gcb9"]', '//default:GSE[@cbName="gcb3"]'],
			},
		'F12: the GSEControl gcb1 of LD0 renamed gcb9 -> its bound GSE is written once': {
			...FIXTURE,
			steps: [
				async (tx) => {
					await tx.update(
						{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
						{ attributes: { name: 'gcb9' } },
					)
				},
			],
			writtenOnce: ['gse-ld0-gcb1'],
			stagedUpdates: { GSE: 1 },
			expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb9"]'],
		},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
