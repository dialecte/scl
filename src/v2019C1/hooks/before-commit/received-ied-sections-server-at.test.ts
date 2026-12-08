import { expectCommitted } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedIedWithAServerAtAccessPoint from './fixtures/a-received-ied-with-a-server-at-access-point.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedIedWithAServerAtAccessPoint }

// a-received-ied-with-a-server-at-access-point.xml: X (dataflow, another project's) serves LD0 from AP1; AP2 reaches
// the same server (ServerAt AP1), so it serves LD0's control blocks too. The address of gcb-x, which has none, is
// this project's to add under the ConnectedAP of either access point.
describe('commit - the address of a received IED control block is written under an access point reaching its server', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"a GSE for gcb-x added under X's AP2 on W2 (AP2's ServerAt names AP1, serving LD0) → committed":
			{
				...FIXTURE,
				write: async (tx) => {
					const gse = await tx.addChild(
						{ tagName: 'ConnectedAP', id: 'cap-x-ap2' },
						{ tagName: 'GSE', attributes: { ldInst: 'LD0', cbName: 'gcb-x' } },
					)
					const address = await tx.addChild(gse, { tagName: 'Address' })
					await tx.addChild(address, {
						tagName: 'P',
						attributes: { type: 'MAC-Address' },
						value: '01-0C-CD-01-00-09',
					})
					await tx.addChild(address, { tagName: 'P', attributes: { type: 'APPID' }, value: '0009' })
				},
				expectedQueries: [
					'//default:SubNetwork[@name="W2"]/default:ConnectedAP[@apName="AP2"]/default:GSE[@cbName="gcb-x"]/default:Address/default:P[@type="APPID"]',
				],
			},
	}

	runSclTestCases.withExport<WriteTestCase>({ testCases, act: expectCommitted })
})
