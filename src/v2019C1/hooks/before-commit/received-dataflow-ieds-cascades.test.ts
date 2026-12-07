import { refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { describe, expect } from 'vitest'

import { collectDeleteCascade } from '@/v2019C1/hooks/before-delete/orphaned-refs'
import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". F (engRight fix) is the other project's IED and is registered under X's gcb-mixed. Deleting F leaves its
// registration in X as it is: the delete's cascade lists it kept, the commit goes through.
describe("commit - a delete's cascade keeps what it may not write in a received dataflow IED", () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"F (the other project's) deleted → committed, X's IEDName F kept and listed": {
			sourceXml: aReceivedDataflowIed,
			write: async (tx) => {
				await tx.delete({ tagName: 'IED', id: 'ied-f' })
			},
			expectedQueries: ['//default:GSEControl[@name="gcb-mixed"]/default:IEDName[.="F"]'],
			unexpectedQueries: ['//default:IED[@name="F"]'],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const [ied] = await source.query.getRecords<Scl.ElementsOf>([{ tagName: 'IED', id: 'ied-f' }])
			if (!ied) throw new Error('F is in the fixture')
			const cascade = await collectDeleteCascade(source.query, {
				roots: [ied],
				emptiesContainers: true,
			})
			expect(
				cascade.fixedKept.map((kept) => `${kept.record.id} in IED ${kept.ied.name} ${kept.effect}`),
			).toEqual(['iedname-mixed-f in IED X deleted'])
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})
