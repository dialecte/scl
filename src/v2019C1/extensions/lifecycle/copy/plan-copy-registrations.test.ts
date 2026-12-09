import { planCopyRegistrations } from './plan-copy-registrations'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyRegistration, PlanCopyRegistrationsParams } from './plan-copy-registrations.types'
import type { SclTest } from '@/v2019C1/test'

const GCB1 = { tagName: 'GSEControl', id: 'gcb1' } as const
const RCB1 = { tagName: 'ReportControl', id: 'rcb1' } as const
const SMV1 = { tagName: 'SampledValueControl', id: 'smv1' } as const
const SUBSCRIBER = { name: 'P1_1' }
const SETTLED = { settled: 'AP1', candidates: ['AP1'] }
const LN_1 = { tagName: 'LN', id: 'ln1' } as const
const LN_2 = { tagName: 'LN', id: 'ln2' } as const

// What an IED copy keeping its inputs takes on the control blocks they name: a GOOSE or SV block gets one IEDName, a
// report block one ClientLN per logical node within its maximum; a block at its maximum or of a fixed publisher gets none.
describe('planCopyRegistrations', () => {
	type TestCase = SclTest.BaseTestCase & {
		params: PlanCopyRegistrationsParams
		expected: CopyRegistration[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'a GOOSE block listing no copy, one access point → an iedname registration naming the settled access point':
			{
				params: {
					subscriber: SUBSCRIBER,
					blocks: [
						{
							block: GCB1,
							publisher: { name: 'P2' },
							listed: ['P1'],
							subscribedLogicalNodes: [LN_1],
							apRef: SETTLED,
						},
					],
				},
				expected: [{ block: GCB1, kind: 'iedname', apRef: 'AP1', logicalNodes: [] }],
			},
		'an SV block → an iedname registration': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: SMV1,
						publisher: { name: 'P2' },
						listed: [],
						subscribedLogicalNodes: [LN_1],
						apRef: SETTLED,
					},
				],
			},
			expected: [{ block: SMV1, kind: 'iedname', apRef: 'AP1', logicalNodes: [] }],
		},
		'an access point the rule settles → the registration names it': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: GCB1,
						publisher: { name: 'P2' },
						listed: [],
						subscribedLogicalNodes: [LN_1],
						apRef: { settled: 'AP2', candidates: ['AP2'] },
					},
				],
			},
			expected: [{ block: GCB1, kind: 'iedname', apRef: 'AP2', logicalNodes: [] }],
		},
		'no access point settled, the original registered AP2 among two candidates → AP2': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: GCB1,
						publisher: { name: 'P2' },
						listed: ['P1'],
						subscribedLogicalNodes: [LN_1],
						apRef: { candidates: ['AP1', 'AP2'], original: 'AP2' },
					},
				],
			},
			expected: [{ block: GCB1, kind: 'iedname', apRef: 'AP2', logicalNodes: [] }],
		},
		'the rule settles AP2, the original registered AP1 → AP2, the settled one wins': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: GCB1,
						publisher: { name: 'P2' },
						listed: ['P1'],
						subscribedLogicalNodes: [LN_1],
						apRef: { settled: 'AP2', candidates: ['AP1', 'AP2'], original: 'AP1' },
					},
				],
			},
			expected: [{ block: GCB1, kind: 'iedname', apRef: 'AP2', logicalNodes: [] }],
		},
		'no access point settled, the original registered AP3 which is no candidate, one candidate AP1 → AP1':
			{
				params: {
					subscriber: SUBSCRIBER,
					blocks: [
						{
							block: GCB1,
							publisher: { name: 'P2' },
							listed: ['P1'],
							subscribedLogicalNodes: [LN_1],
							apRef: { candidates: ['AP1'], original: 'AP3' },
						},
					],
				},
				expected: [{ block: GCB1, kind: 'iedname', apRef: 'AP1', logicalNodes: [] }],
			},
		'no access point settled, one candidate → that one': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: GCB1,
						publisher: { name: 'P2' },
						listed: [],
						subscribedLogicalNodes: [LN_1],
						apRef: { candidates: ['AP1'] },
					},
				],
			},
			expected: [{ block: GCB1, kind: 'iedname', apRef: 'AP1', logicalNodes: [] }],
		},
		'no access point settled, two candidates, no original registration → unsettled, nothing registered':
			{
				params: {
					subscriber: SUBSCRIBER,
					blocks: [
						{
							block: GCB1,
							publisher: { name: 'P2' },
							listed: [],
							subscribedLogicalNodes: [LN_1],
							apRef: { candidates: ['AP1', 'AP2'] },
						},
					],
				},
				expected: [{ block: GCB1, kind: 'unsettled', logicalNodes: [] }],
			},
		'a report block with room for two clients, two logical nodes subscribed → a client registration of both':
			{
				params: {
					subscriber: SUBSCRIBER,
					blocks: [
						{
							block: RCB1,
							publisher: { name: 'P2' },
							listed: ['P1'],
							clients: { max: 3, held: 1 },
							subscribedLogicalNodes: [LN_1, LN_2],
							apRef: SETTLED,
						},
					],
				},
				expected: [{ block: RCB1, kind: 'client', apRef: 'AP1', logicalNodes: [LN_1, LN_2] }],
			},
		'a report block with one place left, two logical nodes subscribed → full, nothing registered': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: RCB1,
						publisher: { name: 'P2' },
						listed: ['P1'],
						clients: { max: 2, held: 1 },
						subscribedLogicalNodes: [LN_1, LN_2],
						apRef: SETTLED,
					},
				],
			},
			expected: [{ block: RCB1, kind: 'full', logicalNodes: [] }],
		},
		'a block of a publisher with the fixed engineering right → fixed, nothing registered': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: GCB1,
						publisher: { name: 'P8', engRight: 'fix' },
						listed: [],
						subscribedLogicalNodes: [LN_1],
						apRef: SETTLED,
					},
				],
			},
			expected: [{ block: GCB1, kind: 'fixed', logicalNodes: [] }],
		},
		'a block already listing the copy’s name (a self-subscription) → no registration': {
			params: {
				subscriber: SUBSCRIBER,
				blocks: [
					{
						block: GCB1,
						publisher: { name: 'P1_1' },
						listed: ['P1_1'],
						subscribedLogicalNodes: [LN_1],
						apRef: SETTLED,
					},
				],
			},
			expected: [],
		},
	}

	function act(testCase: TestCase): void {
		expect(planCopyRegistrations(testCase.params)).toEqual(testCase.expected)
	}

	runSclTestCases.generic(testCases, act)
})
