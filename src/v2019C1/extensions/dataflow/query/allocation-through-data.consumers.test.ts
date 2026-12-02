import { crossing } from './crossing'
import mappedXml from './fixtures/signals-naming-data-mapped-logical-nodes.xml?raw'
import { ofIed } from './of-ied'
import { ofSourceRef } from './of-source-ref'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Dataflow, DanglingLink, SpecifiedDataflow } from '../dataflow.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type Allocation = SpecifiedDataflow['specification']['allocation']

/** The fixture holds mapped uuids naming nothing on purpose. */
const BROKEN_ON_PURPOSE = 'the fixture holds DOS naming no logical node, to be listed as dangling'

const B1 = 'ied-b1'
const P1 = 'ied-p1'

/** The ids of the two signals of the fixture whose allocation the cases read, in the dataflows given. */
function signalIdsOf(dataflows: readonly Dataflow[]): string[] {
	return dataflows.flatMap(function idOfSpecified(dataflow) {
		const id = dataflow.kind === 'specified' ? dataflow.signal.id : undefined
		return id === 'sr-t1-opgen' || id === 'sr-t2' ? [id] : []
	})
}

// A signal not implemented yet is seen through the IEDs of its two LNodes: P1 publishes what a DOS of the sender maps to it.
describe('allocation through data - the dataflows of an IED and those crossing IEDs', () => {
	type ConsumerCase = SclTest.BaseXmlTestCase & {
		read: (
			query: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']['query'],
		) => Promise<string[]>
		expected: string[]
	}

	const testCases: SclTest.TestCases<ConsumerCase> = {
		// T1's DOS Op names a logical node of P1; the sender is T1, the subscriber B1
		'P1 publishes the signal naming the data its logical node implements': {
			sourceXml: mappedXml,
			allowIncoherentReferences: BROKEN_ON_PURPOSE,
			read: async (query) => {
				const { published } = await ofIed(query, { ref: { tagName: 'IED', id: P1 } })
				return signalIdsOf(published)
			},
			expected: ['sr-t1-opgen'],
		},
		// the same signals, read from the subscriber side: T2's DOS Op names a logical node of B1 itself
		'B1 subscribes the inter-ied signal and the same-ied one': {
			sourceXml: mappedXml,
			allowIncoherentReferences: BROKEN_ON_PURPOSE,
			read: async (query) => {
				const { subscribed } = await ofIed(query, { ref: { tagName: 'IED', id: B1 } })
				return signalIdsOf(subscribed)
			},
			expected: ['sr-t1-opgen', 'sr-t2'],
		},
		// only the signal whose two sides are in two IEDs crosses
		'dataflows crossing B1 list the inter-ied signal and not the same-ied one': {
			sourceXml: mappedXml,
			allowIncoherentReferences: BROKEN_ON_PURPOSE,
			read: async (query) => {
				const crossings = await crossing(query, { ieds: [{ tagName: 'IED', id: B1 }] })
				return signalIdsOf(crossings)
			},
			expected: ['sr-t1-opgen'],
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<ConsumerCase>): Promise<void> {
		const found = await testCase.read(source.query)
		expect(found).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport<ConsumerCase>({ testCases, act })
})

// The mapping is by uuid: what implements the data is followed by the hooks the logical node already has.
describe('allocation through data - the mapped logical node renamed or deleted', () => {
	type FollowCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
		other: string | undefined
		allocation: Allocation
		dangling?: DanglingLink[]
	}

	const testCases: SclTest.TestCases<FollowCase> = {
		// the DOS names the logical node by its uuid, so its inst changing leaves it implemented
		'the logical node implementing the data renumbered → still P1': {
			sourceXml: mappedXml,
			allowIncoherentReferences: BROKEN_ON_PURPOSE,
			write: async (tx) => {
				await tx.update({ tagName: 'LN', id: 'ln-ptrc-p1' }, { attributes: { inst: '3' } })
			},
			other: P1,
			allocation: 'inter-ied',
		},
		// the delete hooks clear the mapping of the DOS naming the logical node: the data then map nothing
		'the logical node deleted → the allocation open, nothing listed': {
			sourceXml: mappedXml,
			allowIncoherentReferences: BROKEN_ON_PURPOSE,
			write: async (tx) => {
				await tx.delete({ tagName: 'LN', id: 'ln-ptrc-p1' })
			},
			other: undefined,
			allocation: 'unallocated',
		},
		'its IED renamed → still P1 under its new name': {
			sourceXml: mappedXml,
			allowIncoherentReferences: BROKEN_ON_PURPOSE,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied-p1' }, { attributes: { name: 'P9' } })
			},
			other: P1,
			allocation: 'inter-ied',
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<FollowCase>): Promise<void> {
		await source.transaction(testCase.write)
		const dataflow = await ofSourceRef(source.query, {
			ref: { tagName: 'SourceRef', id: 'sr-t1-opgen' },
		})
		expect({
			other: dataflow.specification.mappedIeds.other?.id,
			allocation: dataflow.specification.allocation,
			dangling: dataflow.implementation.dangling,
		}).toEqual({
			other: testCase.other,
			allocation: testCase.allocation,
			dangling: testCase.dangling ?? [],
		})
	}

	runSclTestCases.withoutExport<FollowCase>({ testCases, act })
})
