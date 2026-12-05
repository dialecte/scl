import { splitFixedIedWrites } from './fixed-ied-writes'

import { toRawRecord } from '@dialecte/core/helpers'
import { describe, expect } from 'vitest'

import aReceivedDataflowIed from '@/v2019C1/hooks/before-commit/fixtures/a-received-dataflow-ied.xml?raw'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer" (S its IED). A cascade removing S's registration from X's gcb-own changes gcb-own's children list with
// it: the list follows the registration's own write, kept with it.
describe('splitFixedIedWrites - a children list in a received dataflow IED follows its children', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		"S's IEDName removed from gcb-own, gcb-own's children list with it → both written, nothing kept":
			{
				sourceXml: aReceivedDataflowIed,
				// the split only reads: the document keeps the registration
				expectedQueries: ['//default:GSEControl[@name="gcb-own"]/default:IEDName[.="S"]'],
			},
	}

	runSclTestCases.withExport({
		testCases,
		act: async ({ source }) => {
			const [registration, controlBlock] = await source.query.getRecords<Scl.ElementsOf>([
				{ tagName: 'IEDName', id: 'iedname-own-s' },
				{ tagName: 'GSEControl', id: 'gcb-own' },
			])
			if (!registration || !controlBlock) throw new Error('both are in the fixture')
			const oldRecord = toRawRecord(controlBlock) as Scl.RawRecord<Scl.ElementsOf>
			const operations: Scl.Operation[] = [
				{
					status: 'deleted',
					oldRecord: toRawRecord(registration) as Scl.RawRecord<Scl.ElementsOf>,
					newRecord: undefined,
				},
				{
					status: 'updated',
					oldRecord,
					newRecord: {
						...oldRecord,
						children: oldRecord.children.filter((child) => child.id !== registration.id),
					},
				},
			]
			const split = await splitFixedIedWrites(source.query, { operations })
			expect(split.kept).toEqual([])
			expect(split.operations).toEqual(operations)
			return { assertOn: 'source' }
		},
	})
})
