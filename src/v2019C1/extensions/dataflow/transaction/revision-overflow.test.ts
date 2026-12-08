import atTheBound from './fixtures/subscribe/subscribe-supervision-param-rev-at-the-bound.xml?raw'
import onePast from './fixtures/subscribe/subscribe-supervision-param-rev-one-past-the-bound.xml?raw'
import receivedOnePast from './fixtures/subscribe/subscribe-supervision-received-dataflow-ied-param-rev-one-past-the-bound.xml?raw'
import receivedCleanupOnePast from './fixtures/unsubscribe/unsubscribe-cleanup-received-dataflow-conf-rev-one-past-the-bound.xml?raw'
import cleanupAtBound from './fixtures/unsubscribe/unsubscribe-cleanup-rights-conf-rev-at-the-bound.xml?raw'
import cleanupOnePast from './fixtures/unsubscribe/unsubscribe-cleanup-rights-conf-rev-one-past-the-bound.xml?raw'
import unsubscribeOnePast from './fixtures/unsubscribe/unsubscribe-supervision-param-rev-one-past-the-bound.xml?raw'
import { subscribe } from './subscribe'
import { unsubscribe } from './unsubscribe'

import { describe, expect } from 'vitest'

import { refusalOf } from '@/v2019C1/hooks/before-commit/__tests__/received-dataflow-ieds-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { ParamRevChange } from './param-rev.types'
import type { RevisionOverflowCase } from './revision-overflow.test-cases.types'
import type { WriteTestCase } from '@/v2019C1/hooks/before-commit/__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

type NotRaised = { val?: { id?: string }; value: string; refusal: string }

const SUBSCRIBER = '//default:IED[@name="S"]'
const REFERENCE = `${SUBSCRIBER}//default:LN[@lnClass="LGOS"]/default:DOI[@name="GoCBRef"]/default:DAI[@name="setSrcRef"]`
function REVISION(params: { logicalNode: 'LN0' | 'LGOS'; value: string }) {
	const node = params.logicalNode === 'LN0' ? 'default:LN0' : 'default:LN[@lnClass="LGOS"]'
	return `${SUBSCRIBER}//${node}/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="${params.value}"]`
}

function raisedOf(changes: readonly ParamRevChange[]): string[] {
	return changes.map((change) => `${change.val.id} ${change.from}→${change.to}`).sort()
}

function notRaisedOf(entries: readonly NotRaised[]): string[] {
	return entries.map((entry) => `${entry.val?.id} ${entry.value} ${entry.refusal}`).sort()
}

/** What a verb result lists of the revisions: the raised, those it does not raise, and the counters a cleanup leaves. */
type RevisionLists = {
	raised: readonly ParamRevChange[]
	notRaised: readonly NotRaised[]
	confRevsNotRaised: readonly NotRaised[]
}

function expectLists(params: { lists: RevisionLists; testCase: RevisionOverflowCase }): void {
	const { lists, testCase } = params
	expect(raisedOf(lists.raised)).toEqual(testCase.expectedRaised)
	expect(notRaisedOf(lists.notRaised)).toEqual(testCase.expectedNotRaised)
	expect(notRaisedOf(lists.confRevsNotRaised)).toEqual(testCase.expectedConfRevsNotRaised ?? [])
}

async function actSubscribe(params: SclTest.ActParams<RevisionOverflowCase>): Promise<void> {
	const { source, testCase } = params
	const result = await source.transaction((tx) =>
		subscribe(tx, {
			extRef: { tagName: 'ExtRef', id: testCase.extRef },
			controlBlock: { tagName: 'GSEControl', id: 'gcb' },
			withCompanions: false,
		}),
	)
	expectLists({
		testCase,
		lists: {
			raised: result.supervisions.paramRevs,
			notRaised: result.supervisions.paramRevsNotRaised,
			confRevsNotRaised: [],
		},
	})
}

async function actUnsubscribe(params: SclTest.ActParams<RevisionOverflowCase>): Promise<void> {
	const { source, testCase } = params
	const result = await source.transaction((tx) =>
		unsubscribe(tx, {
			extRefs: [{ tagName: 'ExtRef', id: testCase.extRef }],
			withCompanions: false,
		}),
	)
	expectLists({
		testCase,
		lists: {
			raised: result.paramRevs,
			notRaised: result.paramRevsNotRaised,
			confRevsNotRaised: [],
		},
	})
}

async function actCleanup(params: SclTest.ActParams<RevisionOverflowCase>): Promise<void> {
	const { source, testCase } = params
	const result = await source.transaction((tx) =>
		unsubscribe(tx, {
			extRefs: [{ tagName: 'ExtRef', id: testCase.extRef }],
			withCompanions: true,
			cleanup: 'unused-data',
		}),
	)
	expectLists({
		testCase,
		lists: {
			raised: result.paramRevs,
			notRaised: result.paramRevsNotRaised,
			confRevsNotRaised: result.confRevsNotRaised.map((entry) => ({
				val: entry.controlBlock,
				value: entry.value,
				refusal: entry.refusal,
			})),
		},
	})
}

// A supervision value written or cleared raises the paramRev (INT32) of the logical node and of the LN0 of its device by
// 10000, up to 2147483647 included. Past it nothing is raised: the value is still written, the revision stays as it is,
// and the result lists it (`paramRevsNotRaised`) with `overflow`.
describe('subscribe - the paramRev of a supervision at the bound of INT32', () => {
	const testCases: SclTest.TestCases<RevisionOverflowCase> = {
		// the LN0 and the LGOS of S state paramRev 2147473647: a raise by 10000 gives the greatest INT32
		'paramRev 2147473647 → raised to 2147483647, nothing listed as not raised': {
			sourceXml: atTheBound,
			extRef: 'ext-general',
			expectedRaised: ['rev-lgos1 2147473647→2147483647', 'rev-ln0 2147473647→2147483647'],
			expectedNotRaised: [],
			expectedQueries: [
				REVISION({ logicalNode: 'LN0', value: '2147483647' }),
				REVISION({ logicalNode: 'LGOS', value: '2147483647' }),
			],
		},
		// the LN0 and the LGOS of S state paramRev 2147473648: a raise by 10000 would pass INT32
		'paramRev 2147473648 → the value written, both revisions left and listed as overflow': {
			sourceXml: onePast,
			extRef: 'ext-general',
			expectedRaised: [],
			expectedNotRaised: ['rev-lgos1 2147473648 overflow', 'rev-ln0 2147473648 overflow'],
			expectedQueries: [
				`${REFERENCE}/default:Val[.="PLD0/LLN0.gcb"]`,
				REVISION({ logicalNode: 'LN0', value: '2147473648' }),
				REVISION({ logicalNode: 'LGOS', value: '2147473648' }),
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actSubscribe })
})

// Clearing a `setSrcRef` value changes a parameter as writing it does: the same bound holds.
describe('unsubscribe - the paramRev of a supervision at the bound of INT32', () => {
	const testCases: SclTest.TestCases<RevisionOverflowCase> = {
		// the LN0 and the LGOS of S state paramRev 2147473648: a raise by 10000 would pass INT32
		'paramRev 2147473648 → the value cleared, both revisions left and listed as overflow': {
			sourceXml: unsubscribeOnePast,
			extRef: 'ext-s',
			expectedRaised: [],
			expectedNotRaised: ['rev-lgos1 2147473648 overflow', 'rev-ln0 2147473648 overflow'],
			expectedQueries: [
				`${REFERENCE}[not(default:Val)]`,
				REVISION({ logicalNode: 'LN0', value: '2147473648' }),
				REVISION({ logicalNode: 'LGOS', value: '2147473648' }),
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actUnsubscribe })
})

// The cleanup of unused data raises the configuration revision (xs:unsignedInt) of a control block whose data set loses
// entries by 10000, up to 4294967295 included. Past it the counter stays and the result lists it (`confRevsNotRaised`).
describe('dataflow verbs - the confRev a cleanup raises at the bound of unsigned 32-bit', () => {
	const testCases: SclTest.TestCases<RevisionOverflowCase> = {
		// the control block g-fixed states confRev 4294957295: a raise by 10000 gives the greatest unsigned int
		'unsubscribe with cleanup, cb-fixed at 4294957295 → raised to 4294967295, nothing listed as not raised':
			{
				sourceXml: cleanupAtBound,
				extRef: 'ext-fixed',
				expectedRaised: [],
				expectedNotRaised: [],
				expectedConfRevsNotRaised: [],
				expectedQueries: ['//default:GSEControl[@name="g-fixed"][@confRev="4294967295"]'],
			},
		// the control block g-fixed states confRev 4294957296: a raise by 10000 would pass unsigned int
		'unsubscribe with cleanup, cb-fixed at 4294957296 → the counter left, listed as overflow': {
			sourceXml: cleanupOnePast,
			extRef: 'ext-fixed',
			expectedRaised: [],
			expectedNotRaised: [],
			expectedConfRevsNotRaised: ['cb-fixed 4294957296 overflow'],
			expectedQueries: ['//default:GSEControl[@name="g-fixed"][@confRev="4294957296"]'],
		},
		// X, received with the dataflow right, sends DS_OWN read only by this project's S and S2; gOwn states confRev
		// 4294957296: S's entry goes, and the commit accepts it with the counter left as it is
		"unsubscribe with cleanup, a received dataflow IED's gOwn at 4294957296 → the entry goes, the counter left, listed as overflow":
			{
				sourceXml: receivedCleanupOnePast,
				extRef: 'ext-s-own-a',
				expectedRaised: [],
				expectedNotRaised: [],
				expectedConfRevsNotRaised: ['gcb-own 4294957296 overflow'],
				expectedQueries: [
					'//default:GSEControl[@name="gOwn"][@confRev="4294957296"]',
					'//default:DataSet[@name="DS_OWN"][count(default:FCDA)=1]/default:FCDA[@doName="Str"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actCleanup })
})

// A received dataflow IED (X, another project's) subscribes to a control block of this project's IED. The supervision
// value is a dataflow action the commit takes; its paramRev is at the bound, so none is raised and no revision is
// written: the commit has no revision write to refuse.
describe('subscribe - a received dataflow IED whose paramRev is at the bound of INT32', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		// X's LLN0 and LGOS1 state paramRev 2147473648: a raise by 10000 would pass INT32
		"X's paramRev 2147473648 subscribed to S's gcb-s → the supervision value written, no revision written, committed":
			{
				sourceXml: receivedOnePast,
				write: async (tx) => {
					await subscribe(tx, {
						extRef: { tagName: 'ExtRef', id: 'ext-x-new' },
						controlBlock: { tagName: 'GSEControl', id: 'gcb-s' },
						withCompanions: false,
					})
				},
				expectedQueries: [
					'//default:LN[@lnClass="LGOS"]//default:DAI[@name="setSrcRef"]/default:Val[.="SLD0/LLN0.gcb-s"]',
					'//default:LN[@lnClass="LGOS"]//default:DAI[@name="paramRev"]/default:Val[.="2147473648"]',
					'//default:LN0//default:DAI[@name="paramRev"]/default:Val[.="2147473648"]',
				],
			},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})
