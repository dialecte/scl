import { unsubscribe } from '../unsubscribe'

import { expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { KeptRegistrationReason } from '../../query/plan-subscription-bookkeeping.types'
import type { KeptCleanupReason, UnsubscribeResult } from '../unsubscribe.types'
import type { SclTest } from '@/v2019C1/test'

/** An unsubscribe result with every element named by its `dev:db-id`. */
export type UnsubscribeResultIds = {
	unbound: string[]
	removed: string[]
	unlinked: string[]
	registrations: { element: string; effect: 'deleted' | 'cleared' }[]
	supervisions: string[]
	kept: {
		element: string
		why: KeptRegistrationReason | KeptCleanupReason
	}[]
	fcdas: string[]
	dataSets: string[]
	controlBlocks: string[]
	paramRevs: { val: string; from: string; to: string }[]
	confRevs: { controlBlock: string; from: string; to: string }[]
}

/** The ExtRefs ended, by id, and what the result lists (any part left out is expected empty). */
export type UnsubscribeTestCase = SclTest.BaseXmlTestCase & {
	extRefs: string[]
	withCompanions?: boolean
	cleanup?: 'subscriptions' | 'unused-data'
	result: Partial<UnsubscribeResultIds>
}

const NOTHING: UnsubscribeResultIds = {
	unbound: [],
	removed: [],
	unlinked: [],
	registrations: [],
	supervisions: [],
	kept: [],
	fcdas: [],
	dataSets: [],
	controlBlocks: [],
	paramRevs: [],
	confRevs: [],
}

/** Ends the subscriptions of each case in a transaction; the document by its queries. */
export function runUnsubscribeCases(params: {
	testCases: SclTest.TestCases<UnsubscribeTestCase>
}): void {
	runSclTestCases.withExport<UnsubscribeTestCase>({
		testCases: params.testCases,
		act: async ({ source, testCase }) => {
			const ended = source.transaction((tx) =>
				unsubscribe(tx, {
					extRefs: testCase.extRefs.map((id) => ({ tagName: 'ExtRef', id })),
					...(testCase.withCompanions === false && { withCompanions: false }),
					...(testCase.cleanup && { cleanup: testCase.cleanup }),
				}),
			)
			await expect(ended.then(idsOf)).resolves.toEqual({ ...NOTHING, ...testCase.result })
		},
	})
}

function idOf(ref: { id?: string }): string {
	return ref.id ?? ''
}

function idsOf(result: UnsubscribeResult): UnsubscribeResultIds {
	return {
		unbound: result.unbound.map(idOf),
		removed: result.removed.map(idOf),
		unlinked: result.unlinked.map(idOf),
		registrations: result.registrations.map((operation) => ({
			element: idOf(operation.element),
			effect: operation.effect,
		})),
		supervisions: result.supervisions.map(idOf),
		kept: result.kept.map((entry) => ({ element: idOf(entry.element), why: entry.why })),
		fcdas: result.fcdas.map(idOf),
		dataSets: result.dataSets.map(idOf),
		controlBlocks: result.controlBlocks.map(idOf),
		paramRevs: result.paramRevs.map((change) => ({
			val: idOf(change.val),
			from: change.from,
			to: change.to,
		})),
		confRevs: result.confRevs.map((change) => ({
			controlBlock: idOf(change.controlBlock),
			from: change.from,
			to: change.to,
		})),
	}
}
