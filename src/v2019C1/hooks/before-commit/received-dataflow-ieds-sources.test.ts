import { expectDataflowRefusal } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RefusedTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowIed }

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". The importing project may write there only what the standard lists for it. An input whose source is not
// one of this project's IEDs refuses the commit.
describe('commit - an input of a received dataflow IED from the other project is refused', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		"an input from F (the other project's IED) added to X → refused on the input, its source not this project's":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'Inputs', id: 'inputs-x' },
						{
							tagName: 'ExtRef',
							attributes: {
								iedName: 'F',
								ldInst: 'LD0',
								prefix: '',
								lnClass: 'IHMI',
								lnInst: '1',
								doName: 'Beh',
								daName: 'stVal',
								intAddr: 'in2',
							},
						},
					)
				},
				reason: 'source-of-other-project',
				record: { tagName: 'ExtRef' },
				unexpectedQueries: ['//default:ExtRef[@iedName="F"]'],
			},
		"the template ext-in1 bound to F (the other project's IED) → refused on the input, its source not this project's":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'ExtRef', id: 'ext-in1' },
						{
							attributes: {
								iedName: 'F',
								ldInst: 'LD0',
								prefix: '',
								lnClass: 'IHMI',
								lnInst: '1',
								doName: 'Beh',
								daName: 'stVal',
							},
						},
					)
				},
				reason: 'source-of-other-project',
				record: { tagName: 'ExtRef', id: 'ext-in1' },
				expectedQueries: ['//default:ExtRef[@intAddr="in1"][not(@iedName)]'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})
