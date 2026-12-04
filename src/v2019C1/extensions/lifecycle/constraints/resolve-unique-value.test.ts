import { DESCRIPTION_KEY } from './__tests__/description-key.constants'
import { readConstraintScope } from './find-constraint-violation'
import subnetworkXml from './fixtures/a-subnetwork-connecting-x-described-bus-and-y-described-main.xml?raw'
import { findUniqueValueInScope } from './resolve-unique-value'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & {
	/** The connection numbered, compared with the subnetwork's connections. */
	candidate: Record<string, string>
	expected: string
}

// The value a placement numbers: the first one free where the element sits, a sibling a tuple reference tells apart by
// uuid not compared.
describe('findUniqueValueInScope — the description a placed connection is numbered to', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		"X's names naming Z's access point by uuid, Y's description -> the next description, X's connection told apart":
			{
				// X's connection is described "Bus", Y's "Main"; Z's access point is connected nowhere
				sourceXml: subnetworkXml,
				candidate: {
					iedName: 'X',
					apName: 'AP1',
					apUuid: 'e0000000-0000-4000-8000-000000000013',
					desc: 'Main',
				},
				expected: 'Main_1',
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const parentRef = { tagName: 'SubNetwork', id: 'subnetwork' } as const
		const read = await readConstraintScope(source.query, { parentRef, childTag: 'ConnectedAP' })
		const scope = { ...read, constraints: [...read.constraints, DESCRIPTION_KEY] }
		expect(
			findUniqueValueInScope({
				scope,
				parentRef,
				childTag: 'ConnectedAP',
				candidate: testCase.candidate,
				attr: 'desc',
			}),
		).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
