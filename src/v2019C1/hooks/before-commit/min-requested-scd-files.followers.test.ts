import aPublisherAndASubscriber from './fixtures/a-publisher-and-a-subscriber-listing-no-scd.xml?raw'
import aSupervisedSubscriber from './fixtures/a-supervised-subscriber-listing-no-scd.xml?raw'
import objectReferenceValues from './fixtures/object-reference-values-listing-no-scd.xml?raw'
import paramRevOne from './fixtures/subscription-bookkeeping-param-rev-one-listing-no-scd.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const PROJECT_UUID = '11111111-2222-3333-4444-555555555555'

/** The entry an IED lists for this project's file, whatever its version. */
function stampOf(iedName: string): string {
	return `//default:IED[@name="${iedName}"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${PROJECT_UUID}"]`
}

// P1 publishes to SUB1 (a-publisher-and-a-subscriber-listing-no-scd.xml). A rename or a delete the references follow
// rewrites the subscriber's ExtRef or the publisher's registration: those follow-ups leave their IED stamped.
describe('tx - an IED whose references follow a rename, or whose registration follows a delete, is stamped', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the publisher renamed: the subscriber (its ExtRef names it) and the publisher stamped': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
			},
			expectedQueries: [stampOf('SUB1'), stampOf('P9')],
		},
		'the logical device of the publisher renamed: the subscriber and the publisher stamped': {
			sourceXml: aPublisherAndASubscriber,
			write: async (tx) => {
				await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD7' } })
			},
			expectedQueries: [stampOf('SUB1'), stampOf('P1')],
		},
		'the control block of the publisher renamed: the subscriber (srcCBName follows) and the publisher stamped':
			{
				sourceXml: aPublisherAndASubscriber,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'GSEControl', id: 'p1-gcb1' },
						{ attributes: { name: 'GCB9' } },
					)
				},
				expectedQueries: [stampOf('SUB1'), stampOf('P1')],
			},
		'the ExtRef of the subscriber deleted: the registration it made is removed from the publisher, both stamped':
			{
				sourceXml: aPublisherAndASubscriber,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'sub1-in1' })
				},
				expectedQueries: [stampOf('SUB1'), stampOf('P1')],
			},
		'several writers reach the subscriber in one transaction (a delete, a rename, its own edit): one entry for the project, current':
			{
				sourceXml: aPublisherAndASubscriber,
				write: async (tx) => {
					await tx.update({ tagName: 'ExtRef', id: 'sub1-in1' }, { attributes: { intAddr: 'In9' } })
					await tx.update(
						{ tagName: 'GSEControl', id: 'p1-gcb1' },
						{ attributes: { name: 'GCB9' } },
					)
					await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD7' } })
				},
				expectedQueries: [
					`//default:IED[@name="SUB1"][count(default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${PROJECT_UUID}"][@version="2"][@revision="B"])=1]`,
				],
			},
		'the control block a subscriber supervises and receives deleted, its supervision value and ExtRef cleared: the subscriber stamped':
			{
				sourceXml: aSupervisedSubscriber,
				write: async (tx) => {
					await tx.delete({ tagName: 'GSEControl', id: 'p-gcb' })
				},
				expectedQueries: [stampOf('S')],
			},
		'the publisher renamed, the object reference values of another IED following the new name: that IED stamped':
			{
				sourceXml: objectReferenceValues,
				write: async (tx) => {
					await tx.update({ tagName: 'IED', id: 'ied-p1' }, { attributes: { name: 'P9' } })
				},
				expectedQueries: [stampOf('S1')],
			},
		'the control block deleted that a subscriber supervises, the paramRev of its supervision raised: the subscriber stamped':
			{
				sourceXml: paramRevOne,
				write: async (tx) => {
					await tx.delete({ tagName: 'GSEControl', id: 'gcb' })
				},
				expectedQueries: ['//default:IED[@name="S"]//default:Val[.="10001"]', stampOf('S')],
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
