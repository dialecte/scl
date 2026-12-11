import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// control-blocks-and-their-addresses.xml: P1 holds LD0 and LD1 on AP1. A first transaction gives P1 a second access point
// AP4, with a server and a logical device LD9. In the next one that device takes the inst LD0, its access point is
// deleted (the device goes with its server), and LD0 of AP1 is renamed LD7 while LD1 takes the inst LD0: the device that
// held LD0 is gone, and so is the server it was read through, when the rename is judged.
describe('a GSE naming its logical device by names alone follows a rename that a deleted device of a deleted access point made ambiguous', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'D1: a names-only GSE of LD0, a device of another access point of P1 held LD0 and was deleted with its access point, LD0 renamed LD7 -> the GSE stays on LD0 and is listed in notFollowed':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
						const accessPoint = await tx.addChild(
							{ tagName: 'IED', id: 'p1' },
							{ tagName: 'AccessPoint', attributes: { name: 'AP4' } },
						)
						const server = await tx.addChild(accessPoint, { tagName: 'Server' })
						await tx.addChild(server, { tagName: 'Authentication' })
						const device = await tx.addChild(server, {
							tagName: 'LDevice',
							attributes: { inst: 'LD9' },
						})
						await tx.addChild(device, {
							tagName: 'LN0',
							attributes: { lnClass: 'LLN0', inst: '', lnType: 'LLN0_T' },
						})
					},
					async (tx) => {
						const [heldDevice] = await tx.findByAttributes({
							tagName: 'LDevice',
							attributes: { inst: 'LD9' },
						})
						await tx.update(heldDevice, { attributes: { inst: 'LD0' } })
						const [accessPoint] = await tx.findByAttributes({
							tagName: 'AccessPoint',
							attributes: { name: 'AP4' },
						})
						await tx.delete(accessPoint)
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD7' } })
						await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD0' } })
					},
				],
				notFollowed: ['GSE ldInst LD0 logical-device-inst-held-by-another'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
				unexpectedQueries: ['//default:GSE[@ldInst="LD7"][not(@cbUuid)]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act: actSteps })
})
