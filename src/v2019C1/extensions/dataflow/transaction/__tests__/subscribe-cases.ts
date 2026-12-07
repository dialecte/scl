import { subscribe } from '../subscribe'
import { unsubscribe } from '../unsubscribe'

import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	SubscribeRefusalReason,
	SubscribeResult,
	SubscribeSupervisionWhy,
} from '../subscribe.types'
import type { SclTest } from '@/v2019C1/test'

/** The control blocks the fixtures hold, by the ref a case names. */
export const GCB = { tagName: 'GSEControl', id: 'gcb' } as const
export const GCB2 = { tagName: 'GSEControl', id: 'gcb2' } as const
export const SMV = { tagName: 'SampledValueControl', id: 'smv' } as const
export const RCB = { tagName: 'ReportControl', id: 'rcb' } as const
export const RCB_NONE = { tagName: 'ReportControl', id: 'rcb-none' } as const

type ControlBlockRef = typeof GCB | typeof GCB2 | typeof SMV | typeof RCB | typeof RCB_NONE

/** A subscribe result with every element named by its `dev:db-id`; a registration created is named `new <tag>`. */
export type SubscribeResultIds = {
	bound: string[]
	registrations: { element: string; effect: 'created' | 'widened' }[]
	mustDecide: { what: 'ap-ref'; subscriber: string; candidates: string[] }[]
	supervisions: SubscribeSupervisionIds
}

/** The supervision a subscribe assigned or left to `implement`, by `dev:db-id`; the case names it to check it, else it is not compared. */
export type SubscribeSupervisionIds = {
	assigned: string[]
	leftToImplement: {
		category: 'LGOS' | 'LSVS'
		why: SubscribeSupervisionWhy
		candidates: string[]
	}[]
	paramRevs: { val: string; from: string; to: string }[]
}

/** The one call of a case and what it gives (any part left out is expected empty), or the reason it is refused. */
export type SubscribeTestCase = SclTest.BaseXmlTestCase & {
	extRef: string
	controlBlock: ControlBlockRef
	withCompanions?: boolean
} & (
		| {
				result: Partial<Omit<SubscribeResultIds, 'supervisions'>> & {
					supervisions?: Partial<SubscribeSupervisionIds>
				}
				refused?: undefined
		  }
		| { refused: SubscribeRefusalReason; result?: undefined }
	)

/** One ExtRef subscribed alone, then unsubscribed alone: the registration created is the one that goes. */
export type RoundTripTestCase = SclTest.BaseXmlTestCase & {
	extRef: string
	controlBlock: ControlBlockRef
	created: 'IEDName' | 'ClientLN'
}

const NOTHING: Omit<SubscribeResultIds, 'supervisions'> = {
	bound: [],
	registrations: [],
	mustDecide: [],
}

const NO_SUPERVISION: SubscribeSupervisionIds = { assigned: [], leftToImplement: [], paramRevs: [] }

/** Subscribes the ExtRef of each case; the document by its queries. */
export function runSubscribeCases(params: {
	testCases: SclTest.TestCases<SubscribeTestCase>
}): void {
	runSclTestCases.withExport<SubscribeTestCase>({
		testCases: params.testCases,
		act: async ({ source, testCase }) => {
			const done = source.transaction((tx) =>
				subscribe(tx, {
					extRef: { tagName: 'ExtRef', id: testCase.extRef },
					controlBlock: testCase.controlBlock,
					...(testCase.withCompanions === false && { withCompanions: false }),
				}),
			)
			const actual = await done.then(idsOf, refusalReasonOf)
			const { supervisions, ...result } = testCase.result ?? {}
			const expected = testCase.refused ?? {
				...NOTHING,
				...result,
				...(supervisions && { supervisions: { ...NO_SUPERVISION, ...supervisions } }),
			}
			// a case that does not name the supervision does not look at it
			expect(supervisions ? actual : withoutSupervision(actual)).toEqual(expected)
		},
	})
}

/** Subscribes then unsubscribes the ExtRef of each case in one transaction. */
export function runRoundTripCases(params: {
	testCases: SclTest.TestCases<RoundTripTestCase>
}): void {
	runSclTestCases.withExport<RoundTripTestCase>({
		testCases: params.testCases,
		act: async ({ source, testCase }) => {
			const extRef = { tagName: 'ExtRef', id: testCase.extRef } as const
			const ended = source.transaction(async (tx) => {
				const bound = await subscribe(tx, {
					extRef,
					controlBlock: testCase.controlBlock,
					withCompanions: false,
				})
				const unbound = await unsubscribe(tx, { extRefs: [extRef], withCompanions: false })
				return { bound, unbound }
			})
			const outcome = ended.then(({ bound, unbound }) => ({
				bound: bound.bound.map((ref) => ref.id),
				created: bound.registrations.map((entry) => `${entry.effect} ${entry.element.tagName}`),
				unbound: unbound.unbound.map((ref) => ref.id),
				goneAgain: unbound.registrations.map(
					(operation) =>
						operation.effect === 'deleted' &&
						bound.registrations.some((entry) => entry.element.id === operation.element.id),
				),
			}))
			await expect(outcome).resolves.toEqual({
				bound: [testCase.extRef],
				created: [`created ${testCase.created}`],
				unbound: [testCase.extRef],
				goneAgain: [true],
			})
		},
	})
}

function withoutSupervision(
	outcome: SubscribeResultIds | string,
): Omit<SubscribeResultIds, 'supervisions'> | string {
	if (typeof outcome === 'string') return outcome
	const { bound, registrations, mustDecide } = outcome
	return { bound, registrations, mustDecide }
}

function refusalReasonOf(error: unknown): string {
	const refusal = toDialecteError(error)
	const meta = refusal?.meta as { reason?: SubscribeRefusalReason } | undefined
	if (refusal?.key === 'DATAFLOW_SUBSCRIBE_REFUSED' && meta?.reason) return meta.reason
	return `not refused: ${String(error)}`
}

function idsOf(result: SubscribeResult): SubscribeResultIds {
	return {
		bound: result.bound.map((ref) => ref.id ?? ''),
		registrations: result.registrations.map((entry) => ({
			element:
				entry.effect === 'created' ? `new ${entry.element.tagName}` : (entry.element.id ?? ''),
			effect: entry.effect,
		})),
		mustDecide: result.mustDecide.map((entry) => ({
			what: entry.what,
			subscriber: entry.subscriber.id ?? '',
			candidates: entry.candidates,
		})),
		supervisions: {
			assigned: result.supervisions.assigned.map((ref) => ref.id ?? ''),
			leftToImplement: result.supervisions.leftToImplement.map((left) => ({
				category: left.category,
				why: left.why,
				candidates: left.candidates.map((ref) => ref.id ?? ''),
			})),
			paramRevs: result.supervisions.paramRevs.map((change) => ({
				val: change.val.id ?? '',
				from: change.from,
				to: change.to,
			})),
		},
	}
}
