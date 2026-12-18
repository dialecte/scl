import { stampOf, unstampedOf } from './__tests__/min-requested-scd-files.helpers'
import dataflowPublisher from './fixtures/a-dataflow-publisher-and-a-subscriber-listing-no-scd.xml?raw'
import fixedPublisher from './fixtures/a-fixed-publisher-and-a-subscriber-listing-no-scd.xml?raw'
import withoutHeader from './fixtures/a-publisher-and-a-subscriber-without-header.xml?raw'
import publisherOfControlBlocks from './fixtures/a-publisher-of-a-goose-and-a-sampled-value-listing-no-scd.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// A rename follows into the addresses of the communication section (GSE, SMV), or into an IED the project does not own
// (engineering right fix or dataflow): the first stamps the publisher, the second leaves the IED unwritten, and a
// Header without a uuid has no SCD to stamp with.
describe('tx - the stamp follows the communication section and leaves out what it must not write', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
	}

	async function deletesTheLogicalNode(tx: Scl.Transaction): Promise<void> {
		await tx.delete({ tagName: 'LN', id: 'p1-ptoc1' })
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'a logical device renamed whose control block has no data set: the publisher stamped through its GSE address':
			{
				sourceXml: publisherOfControlBlocks,
				write: async (tx) => {
					await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD7' } })
				},
				expectedQueries: ['//default:GSE[@ldInst="LD7"]', stampOf('P1')],
			},
		'a logical device renamed whose sampled value control has no data set: the publisher stamped through its SMV address':
			{
				sourceXml: publisherOfControlBlocks,
				write: async (tx) => {
					await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD7' } })
				},
				expectedQueries: ['//default:SMV[@ldInst="LD7"]', stampOf('P1')],
			},
		'a logical node deleted, the document holding no Header: no IED stamped': {
			sourceXml: withoutHeader,
			write: deletesTheLogicalNode,
			expectedQueries: [
				'//default:IED[@name="SUB1"][not(.//default:MinRequestedSCDFiles)]',
				'//default:IED[@name="P1"][not(.//default:MinRequestedSCDFiles)]',
			],
		},
		'the input of the subscriber deleted, the publisher with the engineering right fix: the subscriber stamped, the publisher not written':
			{
				sourceXml: fixedPublisher,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'sub1-in1' })
				},
				expectedQueries: [stampOf('SUB1'), unstampedOf('P1')],
			},
		'the input of the subscriber deleted, the publisher received with dataflow: both stamped (the registration removed is a dataflow action)':
			{
				sourceXml: dataflowPublisher,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'sub1-in1' })
				},
				expectedQueries: [stampOf('SUB1'), stampOf('P1')],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(testCase.write)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
