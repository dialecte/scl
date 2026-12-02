import cleanupSameNameXml from './fixtures/unlock-lnode/cleanup-same-name.xml?raw'
import cleanupXml from './fixtures/unlock-lnode/cleanup.xml?raw'
import unsubscribeOthersDanglingXml from './fixtures/unlock-lnode/unsubscribe-others-dangling.xml?raw'
import unsubscribeOthersXml from './fixtures/unlock-lnode/unsubscribe-others.xml?raw'
import unsubscribeXml from './fixtures/unlock-lnode/unsubscribe.xml?raw'
import { unlockLNode } from './unlock-lnode'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { UnlockLNodeParams, UnlockLNodeResult } from './unlock-lnode.types'
import type { UnsubscribeResult } from '@/v2019C1/extensions/dataflow/transaction/unsubscribe.types'
import type { SclTest } from '@/v2019C1/test'

type UnsubscribeIds = {
	unbound: string[]
	removed: string[]
	unlinked: string[]
	registrations: { element: string; effect: 'deleted' | 'cleared' }[]
	supervisions: string[]
	kept: UnsubscribeResult['kept']
}

describe('unlockLNode: subscriptions', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		unsubscribeOthers?: boolean
		expected: UnsubscribeIds
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// The target receives Op.stVal plus a q companion from P; R subscribes to the target's Pos.stVal.
		'by default -> its own ExtRefs and companions end; other LNodes stay subscribed': {
			sourceXml: unsubscribeXml,
			expectedQueries: [
				'//default:ExtRef[@intAddr="Trip.stVal"][not(@iedName)]',
				'//default:ExtRef[@intAddr="Trip.q"][not(@iedName)]',
				'//v2019C1:SourceRef[@input="Trip"][not(@extRefUuid)]',
				'//default:ExtRef[@intAddr="State.stVal"][@iedName="T"]',
				'//v2019C1:SourceRef[@input="State"][@extRefUuid]',
				'//default:GSEControl[@appID="T-GCB"]/default:IEDName[text()="R"]',
			],
			unexpectedQueries: [
				'//default:ExtRef[@intAddr="Trip.stVal"][@iedName]',
				'//default:ExtRef[@intAddr="Trip.q"][@iedName]',
				'//default:GSEControl[@appID="P-GCB"]/default:IEDName',
			],
			expected: {
				unbound: ['target-ext-q', 'target-ext-stval'],
				removed: [],
				unlinked: ['target-source'],
				registrations: [{ element: 'registration-p', effect: 'deleted' }],
				supervisions: [],
				kept: [],
			},
		},
		// The same target and subscriptions exercise the explicit opt-in for ending R's input.
		"unsubscribeOthers -> other LNodes' specified inputs from it end too": {
			sourceXml: unsubscribeXml,
			unsubscribeOthers: true,
			expectedQueries: [
				'//default:ExtRef[@intAddr="Trip.stVal"][not(@iedName)]',
				'//default:ExtRef[@intAddr="Trip.q"][not(@iedName)]',
				'//default:ExtRef[@intAddr="State.stVal"][not(@iedName)]',
				'//v2019C1:SourceRef[@input="Trip"][not(@extRefUuid)]',
				'//v2019C1:SourceRef[@input="State"][not(@extRefUuid)]',
			],
			unexpectedQueries: [
				'//default:GSEControl[@appID="P-GCB"]/default:IEDName',
				'//default:GSEControl[@appID="T-GCB"]/default:IEDName',
			],
			expected: {
				unbound: ['receiver-ext', 'target-ext-q', 'target-ext-stval'],
				removed: [],
				unlinked: ['receiver-source', 'target-source'],
				registrations: [
					{ element: 'registration-p', effect: 'deleted' },
					{ element: 'registration-target', effect: 'deleted' },
				],
				supervisions: [],
				kept: [],
			},
		},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const result = await source.transaction((tx) =>
				unlockLNode(tx, {
					lnode: { tagName: 'LNode', id: 'lnode-target' },
					...(testCase.unsubscribeOthers && { unsubscribeOthers: true }),
				}),
			)
			expect(result).toHaveProperty('unsubscribe')
			expect(unsubscribeIds(result)).toEqual(testCase.expected)
			expect(result.unlinkedControls).toEqual([])
			return { assertOn: 'source' }
		},
	})
})

describe('unlockLNode: signals of other LNodes', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		unsubscribeOthers?: boolean
		unlinkedControls: string[]
		unbound: string[]
	}

	// B reads T's Pos by a SourceRef plus a companion; C controls T's Pos by a ControlRef linked to an ExtCtrl; D's ControlRef is implemented by nothing; X and T's own input read without any SourceRef.
	const testCases: SclTest.TestCases<TestCase> = {
		// C's ControlRef names its ExtCtrl by uuid: it is implemented.
		'unsubscribeOthers, implemented ControlRefs of another LNode controlling it -> their implementation links are cleared, the ExtCtrl kept':
			{
				sourceXml: unsubscribeOthersXml,
				unsubscribeOthers: true,
				expectedQueries: [
					'//default:LNode[@lnInst="1"][@lnClass="CSWI"]//v2019C1:ControlRef[@output="Close"][not(@extCtrlUuid)][not(@extCtrlAddr)][@controlledLNodeUuid="10000000-0000-4000-8000-000000000001"][@controlledDoName="Pos"]',
					'//default:ExtCtrl[@uuid="30000000-0000-4000-8000-000000000003"][@intAddr="Close"][@iedName="T"][@doName="Pos"]',
				],
				unlinkedControls: ['c-control-addr', 'c-control'],
				unbound: ['b-ext-q', 'b-ext-stval'],
			},
		// c-control-addr names its ExtCtrl by address only (extCtrlAddr, no uuid): clearing the uuid alone would leave it linked.
		'unsubscribeOthers, a ControlRef implemented by address only -> its extCtrlAddr is cleared, the ExtCtrl kept':
			{
				sourceXml: unsubscribeOthersXml,
				unsubscribeOthers: true,
				expectedQueries: [
					'//v2019C1:ControlRef[@output="Trip"][not(@extCtrlUuid)][not(@extCtrlAddr)][@controlledDoName="Pos"]',
					'//default:ExtCtrl[@intAddr="Trip"][@iedName="T"][@doName="Pos"]',
				],
				unlinkedControls: ['c-control-addr', 'c-control'],
				unbound: ['b-ext-q', 'b-ext-stval'],
			},
		// c-control-dangling names an ExtCtrl uuid that exists nowhere: the signal still names its implementation.
		'unsubscribeOthers, a ControlRef whose ExtCtrl uuid names nothing -> unlinked too': {
			sourceXml: unsubscribeOthersDanglingXml,
			allowIncoherentReferences: 'the ControlRef names an ExtCtrl that is not in the document',
			unsubscribeOthers: true,
			expectedQueries: ['//v2019C1:ControlRef[@output="Open"][not(@extCtrlUuid)]'],
			unlinkedControls: ['c-control-dangling'],
			unbound: [],
		},
		// The same document with the default option: nothing of another LNode is touched.
		'without unsubscribeOthers -> other LNodes keep their controls and inputs': {
			sourceXml: unsubscribeOthersXml,
			expectedQueries: [
				'//v2019C1:ControlRef[@output="Close"][@extCtrlUuid="30000000-0000-4000-8000-000000000003"]',
				'//v2019C1:ControlRef[@output="Trip"][@extCtrlAddr="C/LD0/CSWI1.Trip"]',
				'//default:ExtRef[@intAddr="State.stVal"][@iedName="T"]',
			],
			unlinkedControls: [],
			unbound: [],
		},
		// D's ControlRef names no ExtCtrl.
		'unsubscribeOthers, a ControlRef controlling it that is not implemented -> untouched, not listed':
			{
				sourceXml: unsubscribeOthersXml,
				unsubscribeOthers: true,
				expectedQueries: [
					'//default:LNode[@lnInst="2"][@lnClass="CSWI"]//v2019C1:ControlRef[@output="Close"][not(@extCtrlUuid)]',
				],
				unlinkedControls: ['c-control-addr', 'c-control'],
				unbound: ['b-ext-q', 'b-ext-stval'],
			},
		// X (engineering right fix) reads T's Pos.stVal by T-GCB with no SourceRef naming T: implementation-only, so the unlock leaves it and is not refused for it.
		'unsubscribeOthers, an input in an IED with engRight fix that no SourceRef links -> stays subscribed, the unlock is not refused':
			{
				sourceXml: unsubscribeOthersXml,
				unsubscribeOthers: true,
				expectedQueries: [
					'//default:ExtRef[@intAddr="Watch.stVal"][@iedName="T"][@srcCBName="GCB"]',
					'//default:GSEControl[@appID="T-GCB"]/default:IEDName[text()="X"]',
				],
				unexpectedQueries: [
					'//default:ExtRef[@intAddr="State.stVal"][@iedName]',
					'//default:GSEControl[@appID="T-GCB"]/default:IEDName[text()="B"]',
				],
				unlinkedControls: ['c-control-addr', 'c-control'],
				unbound: ['b-ext-q', 'b-ext-stval'],
			},
		// T's own input Trip reads Q with no SourceRef: subscriber side, never touched.
		'an input in the unlocked LNode no SourceRef links -> stays subscribed': {
			sourceXml: unsubscribeOthersXml,
			unsubscribeOthers: true,
			expectedQueries: [
				'//default:ExtRef[@intAddr="Trip.general"][@iedName="Q"]',
				'//default:GSEControl[@appID="Q-GCB"]/default:IEDName[text()="T"]',
			],
			unlinkedControls: ['c-control-addr', 'c-control'],
			unbound: ['b-ext-q', 'b-ext-stval'],
		},
		// b-ext-q shares B's LN, data object and control block with the specified b-ext-stval.
		'unsubscribeOthers, an implementation-only input sharing the data object and control block of an ended one -> ends with it':
			{
				sourceXml: unsubscribeOthersXml,
				unsubscribeOthers: true,
				expectedQueries: ['//default:ExtRef[@intAddr="State.q"][not(@iedName)]'],
				unlinkedControls: ['c-control-addr', 'c-control'],
				unbound: ['b-ext-q', 'b-ext-stval'],
			},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const result = await source.transaction((tx) =>
				unlockLNode(tx, {
					lnode: { tagName: 'LNode', id: 'lnode-target' },
					...(testCase.unsubscribeOthers && { unsubscribeOthers: true }),
				}),
			)
			expect(result.unlinkedControls).toEqual(
				testCase.unlinkedControls.map((id) => ({ tagName: 'ControlRef', id })),
			)
			expect(result.unsubscribe.unbound.map(({ id }) => id).sort()).toEqual(testCase.unbound)
			return { assertOn: 'source' }
		},
	})
})

describe('unlockLNode: publisher data', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		cleanup?: UnlockLNodeParams['cleanup']
		cleaned: { fcdas: string[]; dataSets: string[]; controlBlocks: string[] }
		kept: { element: string; why: string }[]
		/** The case lists every kept element: nothing else is kept. */
		keptComplete?: true
		/** Elements the cleanup must not keep. */
		notKept?: string[]
	}

	const nothingCleaned = { fcdas: [], dataSets: [], controlBlocks: [] }
	const testCases: SclTest.TestCases<TestCase> = {
		// P's services let its data go: it is read by nothing else once the target's input ends.
		'cleanup unused-data, the publisher capabilities allow it -> its entries, data set, control block and GSE go':
			{
				sourceXml: cleanupXml,
				cleanup: 'unused-data',
				expectedQueries: ['//default:ConnectedAP[@iedName="Q"]/default:GSE[@cbName="GCB"]'],
				unexpectedQueries: [
					'//default:IED[@name="P"]//default:DataSet',
					'//default:GSEControl[@appID="P-GCB"]',
					'//default:ConnectedAP[@iedName="P"]/default:GSE',
				],
				cleaned: { fcdas: ['fcda-p'], dataSets: ['ds-p'], controlBlocks: ['cb-p'] },
				kept: [],
				notKept: ['fcda-p', 'ds-p', 'cb-p'],
			},
		// Q's ConfDataSet modify is false: its data sets cannot be modified.
		'cleanup unused-data, ConfDataSet modify false -> the entries and data set stay, the control block too':
			{
				sourceXml: cleanupXml,
				cleanup: 'unused-data',
				expectedQueries: [
					'//default:IED[@name="Q"]//default:DataSet/default:FCDA',
					'//default:GSEControl[@appID="Q-GCB"]',
				],
				cleaned: { fcdas: ['fcda-p'], dataSets: ['ds-p'], controlBlocks: ['cb-p'] },
				kept: [
					{ element: 'fcda-q', why: 'not-modifiable' },
					{ element: 'ds-q', why: 'not-modifiable' },
					{ element: 'cb-q', why: 'used' },
				],
			},
		// R's GSESettings datSet is Fix: both the reference and the data set structure are fixed.
		'cleanup unused-data, GSESettings datSet Fix -> the data set structure stays': {
			sourceXml: cleanupXml,
			cleanup: 'unused-data',
			expectedQueries: [
				'//default:IED[@name="R"]//default:DataSet/default:FCDA',
				'//default:GSEControl[@appID="R-GCB"][@datSet="DS-R"]',
			],
			cleaned: { fcdas: ['fcda-p'], dataSets: ['ds-p'], controlBlocks: ['cb-p'] },
			kept: [
				{ element: 'fcda-r', why: 'fixed' },
				{ element: 'ds-r', why: 'fixed' },
				{ element: 'cb-r', why: 'fixed' },
			],
		},
		// S's GSESettings holds no datSet: it defaults to Fix.
		'cleanup unused-data, GSESettings without datSet (default Fix) -> the data set structure stays':
			{
				sourceXml: cleanupXml,
				cleanup: 'unused-data',
				expectedQueries: [
					'//default:IED[@name="S"]//default:DataSet/default:FCDA',
					'//default:GSEControl[@appID="S-GCB"][@datSet="DS-S"]',
				],
				cleaned: { fcdas: ['fcda-p'], dataSets: ['ds-p'], controlBlocks: ['cb-p'] },
				kept: [
					{ element: 'fcda-s', why: 'fixed' },
					{ element: 'ds-s', why: 'fixed' },
					{ element: 'cb-s', why: 'fixed' },
				],
			},
		// P and R both name their data set DS (names are unique only within a logical node): P's services allow its cleanup, R's datSet is Fix; each publisher's data is judged by its own settings.
		'cleanup unused-data, two publishers naming their data set alike -> each is cleaned or kept by its own settings':
			{
				sourceXml: cleanupSameNameXml,
				cleanup: 'unused-data',
				expectedQueries: [
					'//default:IED[@name="R"]//default:DataSet[@name="DS"]/default:FCDA',
					'//default:IED[@name="R"]//default:GSEControl[@appID="R-GCB"]',
				],
				unexpectedQueries: ['//default:IED[@name="P"]//default:DataSet'],
				cleaned: { fcdas: ['fcda-p'], dataSets: ['ds-p'], controlBlocks: ['cb-p'] },
				kept: [
					{ element: 'fcda-r', why: 'fixed' },
					{ element: 'ds-r', why: 'fixed' },
					{ element: 'cb-r', why: 'fixed' },
				],
				keptComplete: true,
			},
		// The same four publishers, no cleanup option: the default only ends subscriptions.
		'no cleanup given -> every publisher keeps its data': {
			sourceXml: cleanupXml,
			expectedQueries: [
				'//default:IED[@name="P"]//default:DataSet/default:FCDA',
				'//default:GSEControl[@appID="P-GCB"]',
				'//default:ConnectedAP[@iedName="P"]/default:GSE',
			],
			cleaned: nothingCleaned,
			kept: [],
			keptComplete: true,
		},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { unsubscribe } = await source.transaction((tx) =>
				unlockLNode(tx, {
					lnode: { tagName: 'LNode', id: 'lnode-target' },
					...(testCase.cleanup && { cleanup: testCase.cleanup }),
				}),
			)
			expect({
				fcdas: unsubscribe.fcdas.map(({ id }) => id).sort(),
				dataSets: unsubscribe.dataSets.map(({ id }) => id).sort(),
				controlBlocks: unsubscribe.controlBlocks.map(({ id }) => id).sort(),
			}).toEqual(testCase.cleaned)
			const keptIds = unsubscribe.kept.map(({ element }) => element.id)
			expect(keptIds.filter((id) => testCase.notKept?.includes(id))).toEqual([])
			expect(
				unsubscribe.kept
					.filter(
						({ element }) =>
							testCase.keptComplete || testCase.kept.some((entry) => entry.element === element.id),
					)
					.map(({ element, why }) => ({ element: element.id, why }))
					.sort((left, right) => left.element.localeCompare(right.element)),
			).toEqual([...testCase.kept].sort((left, right) => left.element.localeCompare(right.element)))
			return { assertOn: 'source' }
		},
	})
})

function unsubscribeIds(result: UnlockLNodeResult): UnsubscribeIds {
	const { unsubscribe } = result
	return {
		unbound: unsubscribe.unbound.map(({ id }) => id).sort(),
		removed: unsubscribe.removed.map(({ id }) => id).sort(),
		unlinked: unsubscribe.unlinked.map(({ id }) => id).sort(),
		registrations: unsubscribe.registrations
			.map(({ element, effect }) => ({ element: element.id, effect }))
			.sort((left, right) => left.element.localeCompare(right.element)),
		supervisions: unsubscribe.supervisions.map(({ id }) => id).sort(),
		kept: unsubscribe.kept,
	}
}
