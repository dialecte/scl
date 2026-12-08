import { runUnsubscribeCases } from './__tests__/unsubscribe-cases'
import receivedDataflow from './fixtures/unsubscribe/unsubscribe-cleanup-received-dataflow.xml?raw'
import { unsubscribe } from './unsubscribe'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { UnsubscribeTestCase } from './__tests__/unsubscribe-cases'
import type { SclTest } from '@/v2019C1/test'

// unsubscribe-cleanup-received-dataflow.xml: this project (Header importer) holds X and X2, received from the project
// exporter with the dataflow right, Y, its own dataflow IED, F, a fix IED of exporter, and its subscribers S (owner
// importer) and S2 (no owner). Each case ends inputs of S, and the commit runs: what the cleanup removes is what the
// commit keeps.
describe('unsubscribe - unused-data cleanup of a received dataflow IED, every client of the data set this project', () => {
	const testCases: SclTest.TestCases<UnsubscribeTestCase> = {
		// DS_OWN: S reads a, S2 reads b, gOwn registers none; both readers are this project's
		"S's input on DS_OWN's entry a ended → the entry goes, gOwn's confRev raised, committed": {
			sourceXml: receivedDataflow,
			extRefs: ['ext-s-own-a'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-s-own-a'],
				kept: [
					{ element: 'fcda-own-b', why: 'used' },
					{ element: 'ds-own', why: 'used' },
					{ element: 'gcb-own', why: 'eng-right-dataflow' },
				],
				fcdas: ['fcda-own-a'],
				confRevs: [{ controlBlock: 'gcb-own', from: '1', to: '10001' }],
			},
			expectedQueries: [
				'//default:GSEControl[@name="gOwn"][@confRev="10001"][@datSet="DS_OWN"]',
				'//default:DataSet[@name="DS_OWN"][count(default:FCDA)=1]/default:FCDA[@doName="Str"]',
			],
			unexpectedQueries: ['//default:DataSet[@name="DS_OWN"]/default:FCDA[@doName="Op"]'],
		},
		// DS_REG: S and S2 registered in gReg; S2's registration stays, so the data set is still sent to it
		"S's input on DS_REG's entry a ended → S's registration goes, the data set still used": {
			sourceXml: receivedDataflow,
			extRefs: ['ext-s-reg-a'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-s-reg-a'],
				registrations: [{ element: 'iedname-reg-s', effect: 'deleted' }],
				kept: [
					{ element: 'fcda-reg-a', why: 'used' },
					{ element: 'fcda-reg-b', why: 'used' },
					{ element: 'ds-reg', why: 'used' },
					{ element: 'gcb-reg', why: 'eng-right-dataflow' },
				],
			},
			expectedQueries: ['//default:DataSet[@name="DS_REG"][count(default:FCDA)=2]'],
		},
		// DS_ALL: S alone, registered, reads both entries; ending both would empty the data set gAll still sends
		"both of S's inputs on DS_ALL ended → no entry goes: the data set is never emptied, all kept eng-right-dataflow":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-all-a', 'ext-s-all-b'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-s-all-a', 'ext-s-all-b'],
					registrations: [{ element: 'iedname-all-s', effect: 'deleted' }],
					kept: [
						{ element: 'fcda-all-a', why: 'eng-right-dataflow' },
						{ element: 'fcda-all-b', why: 'eng-right-dataflow' },
						{ element: 'ds-all', why: 'eng-right-dataflow' },
						{ element: 'gcb-all', why: 'eng-right-dataflow' },
					],
				},
				expectedQueries: [
					'//default:DataSet[@name="DS_ALL"][count(default:FCDA)=2]',
					'//default:GSEControl[@name="gAll"][@datSet="DS_ALL"][@confRev="1"]',
				],
			},
		// DS_OWN and DS_ALL in one call: each data set is judged alone, DS_OWN loses S's entry, DS_ALL stays whole
		"S's inputs on DS_OWN's entry a and on both of DS_ALL's ended → DS_OWN's entry goes, DS_ALL kept whole":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-own-a', 'ext-s-all-a', 'ext-s-all-b'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-s-own-a', 'ext-s-all-a', 'ext-s-all-b'],
					registrations: [{ element: 'iedname-all-s', effect: 'deleted' }],
					kept: [
						{ element: 'fcda-own-b', why: 'used' },
						{ element: 'fcda-all-a', why: 'eng-right-dataflow' },
						{ element: 'fcda-all-b', why: 'eng-right-dataflow' },
						{ element: 'ds-own', why: 'used' },
						{ element: 'ds-all', why: 'eng-right-dataflow' },
						{ element: 'gcb-own', why: 'eng-right-dataflow' },
						{ element: 'gcb-all', why: 'eng-right-dataflow' },
					],
					fcdas: ['fcda-own-a'],
					confRevs: [{ controlBlock: 'gcb-own', from: '1', to: '10001' }],
				},
				expectedQueries: [
					'//default:DataSet[@name="DS_OWN"][count(default:FCDA)=1]',
					'//default:DataSet[@name="DS_ALL"][count(default:FCDA)=2]',
				],
			},
		// Y: dataflow right, owner importer: this project's own dataflow IED keeps its publisher data
		"S's input on Y's DS_Y entry a ended → Y is this project's: everything kept eng-right-dataflow":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-y-a'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-s-y-a'],
					kept: [
						{ element: 'fcda-y-a', why: 'eng-right-dataflow' },
						{ element: 'fcda-y-b', why: 'eng-right-dataflow' },
						{ element: 'ds-y', why: 'eng-right-dataflow' },
						{ element: 'gcb-y', why: 'eng-right-dataflow' },
					],
				},
				expectedQueries: ['//default:DataSet[@name="DS_Y"][count(default:FCDA)=2]'],
			},
	}

	runUnsubscribeCases({ testCases })
})

describe('unsubscribe - unused-data cleanup of a received dataflow IED, a client of another project', () => {
	const testCases: SclTest.TestCases<UnsubscribeTestCase> = {
		// DS_MIXED: S reads a, F (a fix IED of exporter) reads b
		"S's input on DS_MIXED's entry a ended → F reads it: entries and data set kept data-set-client-of-other-project":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-mixed-a'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-s-mixed-a'],
					kept: [
						{ element: 'fcda-mixed-a', why: 'data-set-client-of-other-project' },
						{ element: 'fcda-mixed-b', why: 'data-set-client-of-other-project' },
						{ element: 'ds-mixed', why: 'data-set-client-of-other-project' },
						{ element: 'gcb-mixed', why: 'eng-right-dataflow' },
					],
				},
				expectedQueries: ['//default:DataSet[@name="DS_MIXED"][count(default:FCDA)=2]'],
			},
		// DS_GHOST: S reads a, b is unread, gGhost registers Z, an IED the document does not hold: another project's
		"S's input on DS_GHOST's entry ended → Z, absent, is registered: kept data-set-client-of-other-project":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-ghost-a'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-s-ghost-a'],
					kept: [
						{ element: 'fcda-ghost-a', why: 'data-set-client-of-other-project' },
						{ element: 'fcda-ghost-b', why: 'data-set-client-of-other-project' },
						{ element: 'ds-ghost', why: 'data-set-client-of-other-project' },
						{ element: 'gcb-ghost', why: 'eng-right-dataflow' },
					],
				},
				expectedQueries: ['//default:DataSet[@name="DS_GHOST"][count(default:FCDA)=2]'],
			},
		// DS_LOG: S reads a, S2 reads b, and X's lcX logs it: X itself, another project's IED, is a client
		"S's input on DS_LOG's entry a ended → X logs it: kept data-set-client-of-other-project": {
			sourceXml: receivedDataflow,
			extRefs: ['ext-s-log-a'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-s-log-a'],
				kept: [
					{ element: 'fcda-log-a', why: 'data-set-client-of-other-project' },
					{ element: 'fcda-log-b', why: 'data-set-client-of-other-project' },
					{ element: 'ds-log', why: 'data-set-client-of-other-project' },
					{ element: 'gcb-log', why: 'eng-right-dataflow' },
				],
			},
			expectedQueries: ['//default:DataSet[@name="DS_LOG"][count(default:FCDA)=2]'],
		},
		// X2: ConfDataSet modify="false"; F reads b: the Services check comes before the client rule
		"S's input on X2's DS_X2 entry a ended → ConfDataSet forbids it: kept not-modifiable": {
			sourceXml: receivedDataflow,
			extRefs: ['ext-s-x2-a'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-s-x2-a'],
				kept: [
					{ element: 'fcda-x2-a', why: 'not-modifiable' },
					{ element: 'fcda-x2-b', why: 'not-modifiable' },
					{ element: 'ds-x2', why: 'not-modifiable' },
					{ element: 'gcb-x2', why: 'eng-right-dataflow' },
				],
			},
			expectedQueries: ['//default:DataSet[@name="DS_X2"][count(default:FCDA)=2]'],
		},
	}

	runUnsubscribeCases({ testCases })
})

// The same ending of DS_ALL's inputs, previewed: the commit prunes no container and takes no write back.
describe('unsubscribe - the commit after a received dataflow cleanup that keeps a data set whole', () => {
	type PreviewCase = SclTest.BaseXmlTestCase & { extRefs: string[] }

	const testCases: SclTest.TestCases<PreviewCase> = {
		// DS_ALL: S alone, registered, reads both entries
		"both of S's inputs on DS_ALL ended, the commit previewed → nothing pruned, nothing taken back":
			{
				sourceXml: receivedDataflow,
				extRefs: ['ext-s-all-a', 'ext-s-all-b'],
			},
	}

	runSclTestCases.withoutExport<PreviewCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const preview = source.transaction(async function previewCommit(tx) {
				await unsubscribe(tx, {
					extRefs: testCase.extRefs.map((id) => ({ tagName: 'ExtRef' as const, id })),
					cleanup: 'unused-data',
				})
				const prune = await tx.cleanUp.commitPrune({ collect: true })
				return {
					containers: prune.containers,
					fixedKept: prune.fixedKept,
					refusals: prune.refusals,
				}
			})
			await expect(preview).resolves.toEqual({ containers: [], fixedKept: [], refusals: [] })
		},
	})
})
