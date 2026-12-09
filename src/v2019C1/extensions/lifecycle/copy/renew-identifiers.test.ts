import { renewIdentifiers } from './renew-identifiers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RenewIdentifiersParams, RenewedIdentifier } from './renew-identifiers.types'
import type { SclTest } from '@/v2019C1/test'

const NOTHING_TAKEN = {
	appID: new Set<string>(),
	smvID: new Set<string>(),
	ldName: new Set<string>(),
}
const P2_TO_P2_1 = { from: 'P2', to: 'P2_1' }
// the logical device instances of the copied IED (its default LD is P2LD0)
const P2_DEVICE_INSTANCES = new Set(['LD0'])

// A copied IED's identifiers that must be unique in the project: a value naming the source IED follows its rename, any
// other value is numbered, a value taken after the follow is numbered further, a free value is kept.
describe('renewIdentifiers', () => {
	type TestCase = SclTest.BaseTestCase & {
		params: RenewIdentifiersParams
		expected: RenewedIdentifier[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'an appID naming the source IED as an object reference → the new IED name in its place': {
			params: {
				identifiers: [{ id: 'gcb1', attribute: 'appID', value: 'P2LD0/LLN0.gcb1' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, appID: new Set(['P2LD0/LLN0.gcb1']) },
			},
			expected: [
				{ id: 'gcb1', attribute: 'appID', value: 'P2LD0/LLN0.gcb1', renewed: 'P2_1LD0/LLN0.gcb1' },
			],
		},
		'an appID naming another IED whose name starts with the source IED’s → numbered, never followed':
			{
				params: {
					identifiers: [{ id: 'gcb1', attribute: 'appID', value: 'P20LD0/LLN0.gcb1' }],
					rename: P2_TO_P2_1,
					deviceInstances: P2_DEVICE_INSTANCES,
					taken: { ...NOTHING_TAKEN, appID: new Set(['P20LD0/LLN0.gcb1']) },
				},
				expected: [
					{
						id: 'gcb1',
						attribute: 'appID',
						value: 'P20LD0/LLN0.gcb1',
						renewed: 'P20LD0/LLN0.gcb1_1',
					},
				],
			},
		'an appID naming no IED, taken → numbered _1': {
			params: {
				identifiers: [{ id: 'gcb1', attribute: 'appID', value: 'X' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, appID: new Set(['X']) },
			},
			expected: [{ id: 'gcb1', attribute: 'appID', value: 'X', renewed: 'X_1' }],
		},
		'an smvID taken with its first number taken too → numbered _2': {
			params: {
				identifiers: [{ id: 'smv1', attribute: 'smvID', value: 'SV' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, smvID: new Set(['SV', 'SV_1']) },
			},
			expected: [{ id: 'smv1', attribute: 'smvID', value: 'SV', renewed: 'SV_2' }],
		},
		'an appID followed to a value the project holds → numbered further': {
			params: {
				identifiers: [{ id: 'gcb1', attribute: 'appID', value: 'P2LD0/LLN0.gcb1' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, appID: new Set(['P2LD0/LLN0.gcb1', 'P2_1LD0/LLN0.gcb1']) },
			},
			expected: [
				{
					id: 'gcb1',
					attribute: 'appID',
					value: 'P2LD0/LLN0.gcb1',
					renewed: 'P2_1LD0/LLN0.gcb1_1',
				},
			],
		},
		'an ldName the project does not hold (another document) → kept': {
			params: {
				identifiers: [{ id: 'ld1', attribute: 'ldName', value: 'AuxLD' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: NOTHING_TAKEN,
			},
			expected: [],
		},
		'an appID naming the source IED, free in the project → the new IED name in its place': {
			params: {
				identifiers: [{ id: 'gcb1', attribute: 'appID', value: 'P2LD0/LLN0.gcb1' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: NOTHING_TAKEN,
			},
			expected: [
				{ id: 'gcb1', attribute: 'appID', value: 'P2LD0/LLN0.gcb1', renewed: 'P2_1LD0/LLN0.gcb1' },
			],
		},
		// the caller puts the default LD names of the project's IEDs among the taken ldNames
		'an ldName equal to the default LD name of another IED → numbered': {
			params: {
				identifiers: [{ id: 'ld1', attribute: 'ldName', value: 'P1LD0' }],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, ldName: new Set(['P1LD0']) },
			},
			expected: [{ id: 'ld1', attribute: 'ldName', value: 'P1LD0', renewed: 'P1LD0_1' }],
		},
		'two values of the copy that would be numbered alike → numbered apart': {
			params: {
				identifiers: [
					{ id: 'gcb1', attribute: 'appID', value: 'A' },
					{ id: 'gcb2', attribute: 'appID', value: 'A' },
				],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, appID: new Set(['A']) },
			},
			expected: [
				{ id: 'gcb1', attribute: 'appID', value: 'A', renewed: 'A_1' },
				{ id: 'gcb2', attribute: 'appID', value: 'A', renewed: 'A_2' },
			],
		},
		'two values of one attribute taken → each numbered on its own': {
			params: {
				identifiers: [
					{ id: 'gcb1', attribute: 'appID', value: 'A' },
					{ id: 'gcb2', attribute: 'appID', value: 'B' },
				],
				rename: P2_TO_P2_1,
				deviceInstances: P2_DEVICE_INSTANCES,
				taken: { ...NOTHING_TAKEN, appID: new Set(['A', 'B']) },
			},
			expected: [
				{ id: 'gcb1', attribute: 'appID', value: 'A', renewed: 'A_1' },
				{ id: 'gcb2', attribute: 'appID', value: 'B', renewed: 'B_1' },
			],
		},
	}

	function act(testCase: TestCase): void {
		expect(renewIdentifiers(testCase.params)).toEqual(testCase.expected)
	}

	runSclTestCases.generic(testCases, act)
})
