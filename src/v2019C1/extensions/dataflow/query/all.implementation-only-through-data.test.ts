import { all } from './all'
import throughDataXml from './fixtures/implementation-only-lnodes-through-data.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ImplementationOnlyDataflow } from '../dataflow.types'
import type { Config } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const FIXTURE = {
	sourceXml: throughDataXml,
	allowIncoherentReferences: 'the fixture holds a DOS naming no logical node on purpose',
}

/** The LNodes unassigned to an IED the logical nodes of B1 GGIO1 implement through their data. */
const SUBSCRIBERS_OF_GGIO = ['lnode-recv', 'lnode-recv2']

/** A list of LNode refs by id. */
function lnodes(...ids: string[]): { tagName: 'LNode'; id: string }[] {
	return ids.map((id) => ({ tagName: 'LNode', id }))
}

/** The LNodes `all()` gives the implementation-only dataflow of the ExtRef. */
async function lnodesOfExtRef(params: {
	query: Core.Query<Config>
	extRef: string
}): Promise<ImplementationOnlyDataflow['lnodes'] | undefined> {
	const dataflows = await all(params.query)
	return dataflows.find(
		(candidate): candidate is ImplementationOnlyDataflow =>
			candidate.kind === 'implementation-only' && candidate.element.id === params.extRef,
	)?.lnodes
}

// The LNodes on the sender side of an implementation-only dataflow are those the logical node its ExtRef names implements,
// as a whole or through the DOS, SDS or DAS of the data the ExtRef names; an LNode bound to that logical node whose named
// data is mapped elsewhere is left out.
describe('all - the LNodes of an implementation-only dataflow, through the data mapping', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		extRef: string
		sender: string[]
		subscriber: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the ExtRef names Ind1 of P1 GGIO1, the DOS Op of TRIP maps to it → TRIP on the sender side': {
			...FIXTURE,
			extRef: 'e-ind1',
			sender: ['lnode-trip'],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Ind2 of P1 GGIO1 → TRIP2, not TRIP whose Op is Ind1': {
			...FIXTURE,
			extRef: 'e-ind2',
			sender: ['lnode-trip2'],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Str of P1 PTRC1 → TRIP through its DOS Str, BOUND bound to PTRC1, in document order':
			{
				...FIXTURE,
				extRef: 'e-str',
				sender: ['lnode-trip', 'lnode-bound'],
				subscriber: SUBSCRIBERS_OF_GGIO,
			},
		'the ExtRef names Op of P1 PTRC1, the DOS Op of BOUND maps to P2 PTOC1 → BOUND left out': {
			...FIXTURE,
			extRef: 'e-op',
			sender: [],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Op of P2 PTOC1 → BOUND through its DOS Op': {
			...FIXTURE,
			extRef: 'e-ptoc',
			sender: ['lnode-bound'],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Ind3.stVal, a DAS under an unmapped DOS names it by mappedDaName → PHS': {
			...FIXTURE,
			extRef: 'e-ind3',
			sender: ['lnode-phs'],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Ind3 only, the mapping is of its data attribute → PHS': {
			...FIXTURE,
			extRef: 'e-ind3-do',
			sender: ['lnode-phs'],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Tr.q, the DAS q under the unmapped DOS Tr maps to the logical node → SPLIT': {
			...FIXTURE,
			extRef: 'e-tr-q',
			sender: ['lnode-split'],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names Ind9, no data mapped to it → no LNode on the sender side': {
			...FIXTURE,
			extRef: 'e-ind9',
			sender: [],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef names no data of P1 GGIO1 → no LNode on the sender side': {
			...FIXTURE,
			extRef: 'e-no-do',
			sender: [],
			subscriber: SUBSCRIBERS_OF_GGIO,
		},
		'the ExtRef in B1 XCBR1, an LNode bound to it whose DOS Pos maps elsewhere → still on the subscriber side':
			{
				...FIXTURE,
				extRef: 'e-xcbr',
				sender: ['lnode-trip', 'lnode-bound'],
				subscriber: ['lnode-recv-bound'],
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const found = await lnodesOfExtRef({ query: source.query, extRef: testCase.extRef })
			expect(found).toEqual({
				sender: lnodes(...testCase.sender),
				subscriber: lnodes(...testCase.subscriber),
			})
		},
	})
})

// Broken or vendor mappings add no LNode to any end, and the dataflow lists nothing for them.
describe('all - the LNodes of an implementation-only dataflow, through mappings that name nothing', () => {
	const testCases: SclTest.TestCases = {
		'LNodes whose data map to a missing uuid, to a logical node of a vendor Private or sit in a vendor Private → on no end of any dataflow':
			FIXTURE,
	}

	runSclTestCases.withoutExport({
		testCases,
		act: async ({ source }) => {
			const dataflows = (await all(source.query)).filter(
				(dataflow): dataflow is ImplementationOnlyDataflow =>
					dataflow.kind === 'implementation-only',
			)
			const listed = dataflows.flatMap((dataflow) =>
				[...dataflow.lnodes.sender, ...dataflow.lnodes.subscriber].map(({ id }) => id),
			)
			expect(listed).not.toContain('lnode-broken')
			expect(listed).not.toContain('lnode-vendor')
		},
	})
})

// Inside a transaction the LNodes follow the data mapping staged.
describe('all - the LNodes of an implementation-only dataflow, through a staged data mapping', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		stage: (tx: Core.Transaction<Config>) => Promise<void>
		sender: Record<string, string[]>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the DOS Op of TRIP2 mapped to Ind1 → TRIP and TRIP2 on the sender side of Ind1, none of Ind2':
			{
				...FIXTURE,
				stage: async (tx) => {
					await tx.update(
						{ tagName: 'DOS', id: 'dos-trip2-op' },
						{ attributes: { mappedDoName: 'Ind1' } },
					)
				},
				sender: { 'e-ind1': ['lnode-trip', 'lnode-trip2'], 'e-ind2': [] },
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const found = await source.transaction(async (tx) => {
				await testCase.stage(tx)
				const dataflows = await all(tx)
				return Object.fromEntries(
					dataflows
						.filter(
							(dataflow): dataflow is ImplementationOnlyDataflow =>
								dataflow.kind === 'implementation-only',
						)
						.map((dataflow) => [dataflow.element.id, dataflow.lnodes.sender.map(({ id }) => id)]),
				)
			})
			for (const [extRef, sender] of Object.entries(testCase.sender)) {
				expect(found[extRef]).toEqual(sender)
			}
		},
	})
})
