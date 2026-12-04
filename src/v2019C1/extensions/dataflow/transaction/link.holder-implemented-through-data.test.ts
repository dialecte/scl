import { setMappedData } from '../../reference/transaction/set-mapped-data'
import { ofSourceRef } from '../query/of-source-ref'
import holderXml from './fixtures/link/holder-implemented-through-its-data.xml?raw'
import { link } from './link'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const FIXTURE = {
	sourceXml: holderXml,
	allowIncoherentReferences:
		'the fixture holds SourceRefs naming ExtRefs by address only on purpose',
}

type TestCase = SclTest.BaseXmlTestCase & {
	signal: Scl.Ref<'SourceRef' | 'ControlRef'>
	implementation: Scl.Ref<'ExtRef' | 'ExtCtrl'>
	/** What the case does in the transaction once it has linked. */
	afterwards?: (tx: Core.Transaction<Config>) => Promise<void>
}

const ref = {
	sourceOfRecv: { tagName: 'SourceRef', id: 'sr-recv-trip' },
	sourceOfBound: { tagName: 'SourceRef', id: 'sr-bound-trip' },
	controlOfRecv: { tagName: 'ControlRef', id: 'cr-recv-close' },
	extOfXcbr: { tagName: 'ExtRef', id: 'ext-xcbr' },
	extOfGgio: { tagName: 'ExtRef', id: 'ext-ggio' },
	extOfPtoc: { tagName: 'ExtRef', id: 'ext-ptoc' },
	ctlOfGgio: { tagName: 'ExtCtrl', id: 'ctl-ggio' },
} as const satisfies Record<string, Scl.Ref<'SourceRef' | 'ControlRef' | 'ExtRef' | 'ExtCtrl'>>

// A holder LNode implemented only through its data (DOS, SDS, DAS) is assigned to no IED: the address `link` writes for its
// signals is the full one, whatever logical node it names and whatever its data are mapped to. Only its own binding changes it.
describe('link - a holder LNode implemented only through its data', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'SourceRef, ExtRef in the logical node its DOS Pos maps to → extRefAddr the full path': {
			...FIXTURE,
			signal: ref.sourceOfRecv,
			implementation: ref.extOfXcbr,
			expectedQueries: [
				'//v2019C1:SourceRef[@extRefUuid="uuid-ext-xcbr"][@extRefAddr="B1/LD0/XCBR1.Trip"]',
			],
		},
		'SourceRef, ExtRef in the other logical node of B1 its data map to → the full path, not the address below the IED':
			{
				...FIXTURE,
				signal: ref.sourceOfRecv,
				implementation: ref.extOfGgio,
				expectedQueries: [
					'//v2019C1:SourceRef[@extRefUuid="uuid-ext-ggio"][@extRefAddr="B1/LD0/GGIO1.Ind1"]',
				],
			},
		'SourceRef, ExtRef in a logical node of another IED → the full path, no allocation refusal': {
			...FIXTURE,
			signal: ref.sourceOfRecv,
			implementation: ref.extOfPtoc,
			expectedQueries: [
				'//v2019C1:SourceRef[@extRefUuid="uuid-ext-ptoc"][@extRefAddr="P2/LD0/PTOC1.Trip"]',
			],
		},
		'SourceRef linked, its data then mapped to another logical node and unmapped → extRefAddr unchanged':
			{
				...FIXTURE,
				signal: ref.sourceOfRecv,
				implementation: ref.extOfXcbr,
				afterwards: async (tx) => {
					await setMappedData(tx, {
						reference: { tagName: 'DOS', id: 'dos-recv-pos' },
						implementation: { ln: { tagName: 'LN', id: 'ln-ggio-b1' }, dataPath: ['Pos'] },
					})
					await setMappedData(tx, {
						reference: { tagName: 'DOS', id: 'dos-recv-pos' },
					})
				},
				expectedQueries: [
					'//v2019C1:SourceRef[@extRefUuid="uuid-ext-xcbr"][@extRefAddr="B1/LD0/XCBR1.Trip"]',
				],
			},
		'SourceRef linked, its LNode bound to the logical node of the ExtRef and then unbound → extRefAddr the full path again':
			{
				...FIXTURE,
				signal: ref.sourceOfRecv,
				implementation: ref.extOfXcbr,
				afterwards: async (tx) => {
					await tx.update(
						{ tagName: 'LNode', id: 'recv' },
						{ attributes: { iedName: 'B1', ldInst: 'LD0', lnUuid: 'uuid-xcbr-b1' } },
					)
					await tx.update(
						{ tagName: 'LNode', id: 'recv' },
						{ attributes: { iedName: 'None', ldInst: undefined, lnUuid: undefined } },
					)
				},
				expectedQueries: [
					'//v2019C1:SourceRef[@extRefUuid="uuid-ext-xcbr"][@extRefAddr="B1/LD0/XCBR1.Trip"]',
				],
			},
		'SourceRef linked, its LNode then bound to the logical node of the ExtRef → extRefAddr the bare intAddr':
			{
				...FIXTURE,
				signal: ref.sourceOfRecv,
				implementation: ref.extOfXcbr,
				afterwards: async (tx) => {
					await tx.update(
						{ tagName: 'LNode', id: 'recv' },
						{ attributes: { iedName: 'B1', ldInst: 'LD0', lnUuid: 'uuid-xcbr-b1' } },
					)
				},
				expectedQueries: ['//v2019C1:SourceRef[@extRefUuid="uuid-ext-xcbr"][@extRefAddr="Trip"]'],
			},
		'ControlRef, ExtCtrl in the logical node its DOS Beh maps to → extCtrlAddr the full path': {
			...FIXTURE,
			signal: ref.controlOfRecv,
			implementation: ref.ctlOfGgio,
			expectedQueries: [
				'//v2019C1:ControlRef[@extCtrlUuid="uuid-ctl-ggio"][@extCtrlAddr="B1/LD0/GGIO1.Close"]',
			],
		},
		'SourceRef of an LNode bound to the logical node of the ExtRef, its DOS Pos mapped elsewhere → extRefAddr the bare intAddr':
			{
				...FIXTURE,
				signal: ref.sourceOfBound,
				implementation: ref.extOfXcbr,
				expectedQueries: ['//v2019C1:SourceRef[@extRefUuid="uuid-ext-xcbr"][@extRefAddr="Trip"]'],
			},
	}

	runSclTestCases.withExport({
		testCases,
		act: async ({ source, testCase }) => {
			await source.transaction(async (tx) => {
				await link(tx, { signal: testCase.signal, implementation: testCase.implementation })
				await testCase.afterwards?.(tx)
			})
			return { assertOn: 'source' }
		},
	})
})

// Written in full, the address of a holder assigned to no IED is read as it is; written below the IED, no IED completes it.
describe('ofSourceRef - the address of a holder LNode implemented only through its data', () => {
	type ReadCase = SclTest.BaseXmlTestCase & {
		signal: Scl.Ref<'SourceRef'>
		element: string | undefined
		dangling: string[]
	}

	const testCases: SclTest.TestCases<ReadCase> = {
		'extRefAddr naming B1 XCBR1 in full → its ExtRef found, nothing dangling': {
			...FIXTURE,
			signal: { tagName: 'SourceRef', id: 'sr-recv-full' },
			element: 'ext-xcbr',
			dangling: [],
		},
		'extRefAddr below the IED → no ExtRef found, the address listed as dangling': {
			...FIXTURE,
			signal: { tagName: 'SourceRef', id: 'sr-recv-below' },
			element: undefined,
			dangling: ['sr-recv-below extRefAddr LD0/XCBR1.Trip'],
		},
	}

	runSclTestCases.withoutExport<ReadCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { implementation } = await ofSourceRef(source.query, { ref: testCase.signal })
			expect(implementation?.element?.id).toEqual(testCase.element)
			expect(
				(implementation?.dangling ?? []).map(
					(link) => `${link.element.id} ${link.attribute} ${link.value}`,
				),
			).toEqual(testCase.dangling)
		},
	})
})
