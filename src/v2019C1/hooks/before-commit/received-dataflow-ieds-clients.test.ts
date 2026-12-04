import { expectDataflowRefusal } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RefusedTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowIed }

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer". The importing project may write there only what the standard lists for it. A data set entry deleted or
// reordered while a client of the data set is not this project's refuses the commit whoever the client is: a
// registration, an input reading its control block, X's own log, a client not in the document.
describe('commit - a data set of a received dataflow IED with a client of the other project is not changed', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		'an entry of DS_MIXED deleted (F, of the other project, is a client) → refused on the entry': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'FCDA', id: 'fcda-mixed-a' })
			},
			reason: 'data-set-client-of-other-project',
			record: { tagName: 'FCDA', id: 'fcda-mixed-a' },
			expectedQueries: ['//default:DataSet[@name="DS_MIXED"]/default:FCDA[@doName="Op"]'],
		},
		"DS_MIXED's entries reordered (F, of the other project, is a client) → refused on the data set":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.any.move(
						{ tagName: 'FCDA', id: 'fcda-mixed-b' },
						{
							parent: { tagName: 'DataSet', id: 'ds-mixed' },
							before: { tagName: 'FCDA', id: 'fcda-mixed-a' },
						},
					)
				},
				reason: 'data-set-client-of-other-project',
				record: { tagName: 'DataSet', id: 'ds-mixed' },
				expectedQueries: ['//default:DataSet[@name="DS_MIXED"]/default:FCDA[1][@doName="Op"]'],
			},
		"DS_GHOST's entry deleted (its client Z is not in the document: the other project's) → refused on the entry":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'FCDA', id: 'fcda-ghost-a' })
				},
				reason: 'data-set-client-of-other-project',
				record: { tagName: 'FCDA', id: 'fcda-ghost-a' },
				expectedQueries: ['//default:DataSet[@name="DS_GHOST"]/default:FCDA'],
			},
		"DS_EXT's entry deleted (F, of the other project, reads gcb-ext through its input) → refused on the entry":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'FCDA', id: 'fcda-ext-a' })
				},
				reason: 'data-set-client-of-other-project',
				record: { tagName: 'FCDA', id: 'fcda-ext-a' },
				expectedQueries: ['//default:DataSet[@name="DS_EXT"]/default:FCDA'],
			},
		"DS_EXT's entry deleted, then F's input reading gcb-ext deleted → refused on the entry, F read it before":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.delete({ tagName: 'FCDA', id: 'fcda-ext-a' })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-f-x' })
				},
				reason: 'data-set-client-of-other-project',
				record: { tagName: 'FCDA', id: 'fcda-ext-a' },
				expectedQueries: [
					'//default:DataSet[@name="DS_EXT"]/default:FCDA',
					'//default:ExtRef[@srcCBName="gcb-ext"]',
				],
			},
		"DS_LOG's entry deleted (X logs it itself: the other project's IED) → refused on the entry": {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'FCDA', id: 'fcda-log-a' })
			},
			reason: 'data-set-client-of-other-project',
			record: { tagName: 'FCDA', id: 'fcda-log-a' },
			expectedQueries: ['//default:DataSet[@name="DS_LOG"]/default:FCDA'],
		},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})
