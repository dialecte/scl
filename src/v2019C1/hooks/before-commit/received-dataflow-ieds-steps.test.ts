import { refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'
import objectReferenceValuesReadByAReceivedDataflowIed from './fixtures/object-reference-values-read-by-a-received-dataflow-ied.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// object-reference-values-read-by-a-received-dataflow-ied.xml: S1 holds the dataflow right and belongs to another
// project; it reads P1 through object reference values. A value in a data object is no dataflow action of the importing
// project: what a commit step would write there is left out and listed (`fixedKept`, with the step); the rest of the
// commit is written.
describe('commit - a step writing a value inside a received dataflow IED is left out and listed', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		"P1 renamed P9, the received S1's values naming P1 → S1's values unchanged and listed, P1's own followed":
			{
				// S1 (dataflow, owner OtherProject) holds val-s1-gocb and val-s1-xcbr naming P1's block and breaker
				sourceXml: objectReferenceValuesReadByAReceivedDataflowIed,
				expectedQueries: [
					'//default:IED[@name="P9"]',
					'//default:Val[.="P1LD0/Q0XCBR1.Pos.stVal"]',
					'//default:Val[.="P1LD0/LLN0.gcb1"]',
				],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		let kept: string[] = []
		await source.transaction(async function renameAndPreview(tx) {
			await tx.update({ tagName: 'IED', id: 'ied-p1' }, { attributes: { name: 'P9' } })
			kept = (await tx.cleanUp.commitPrune()).fixedKept.map(
				(write) =>
					`${write.step} ${write.record.tagName} ${write.record.id} in IED ${write.ied.name} ${write.status}`,
			)
		})
		expect(kept).toEqual([
			'objectReferenceValues Val val-s1-gocb in IED S1 updated',
			'objectReferenceValues Val val-s1-xcbr in IED S1 updated',
		])
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer" (S its IED). What a commit step writes in X as the follower of a dataflow action of this project is
// written whole, the parents' children lists with it; nothing is listed as kept.
describe('commit - a step following a dataflow action in a received dataflow IED is written whole', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"X's two inputs deleted → the emptied Inputs pruned from LN0, committed": {
			sourceXml: aReceivedDataflowIed,
			write: async (tx) => {
				await tx.delete({ tagName: 'ExtRef', id: 'ext-s' })
				await tx.delete({ tagName: 'ExtRef', id: 'ext-in1' })
			},
			unexpectedQueries: ['//default:IED[@name="X"]//default:Inputs'],
		},
		"S (this project's) deleted whole → X's registrations of S go with it, committed": {
			sourceXml: aReceivedDataflowIed,
			write: async (tx) => {
				await tx.delete({ tagName: 'IED', id: 'ied-s' })
			},
			unexpectedQueries: [
				'//default:IED[@name="S"]',
				'//default:IEDName[.="S"]',
				'//default:ClientLN[@iedName="S"]',
			],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			let kept: string[] = []
			const refused = await refusalOf({
				source,
				write: async (tx) => {
					await testCase.write(tx)
					kept = (await tx.cleanUp.commitPrune()).fixedKept.map(
						(write) => `${write.step} ${write.record.id}`,
					)
				},
			})
			expect(refused).toBeUndefined()
			expect(kept).toEqual([])
			return { assertOn: 'source' }
		},
	})
})
