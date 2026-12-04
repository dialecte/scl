import { DESCRIPTION_KEY } from './__tests__/description-key.constants'
import { readConstraintScope } from './find-constraint-violation'
import subnetworkXml from './fixtures/a-subnetwork-connecting-x-described-bus-and-y-described-main.xml?raw'
import { placementViolation } from './placement-violation'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ConstraintViolation } from './find-constraint-violation.types'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & {
	/** The connection compared with the subnetwork's connections. */
	candidate: Record<string, string>
	expected: ConstraintViolation | null
}

// The violation a placement resolves: the first one over the constraints, a sibling a tuple reference tells apart by
// uuid not compared.
describe('placementViolation — the key a placed connection takes', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		"X's names naming Z's access point by uuid, Y's description -> Y's description, X's connection told apart":
			{
				// X's connection is described "Bus", Y's "Main"; Z's access point is connected nowhere
				sourceXml: subnetworkXml,
				candidate: {
					iedName: 'X',
					apName: 'AP1',
					apUuid: 'e0000000-0000-4000-8000-000000000013',
					desc: 'Main',
				},
				expected: {
					constraint: 'uniqueDescInSubNetwork',
					fields: ['desc'],
					offendingId: 'connection-y',
				},
			},
		"X's names naming X's access point by uuid, Y's description -> X's names, the same access point":
			{
				// X's connection is described "Bus", Y's "Main"; Z's access point is connected nowhere
				sourceXml: subnetworkXml,
				candidate: {
					iedName: 'X',
					apName: 'AP1',
					apUuid: 'e0000000-0000-4000-8000-000000000011',
					desc: 'Main',
				},
				expected: {
					constraint: 'uniqueConnectedAP',
					fields: ['iedName', 'apName'],
					offendingId: 'connection-x',
				},
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const read = await readConstraintScope(source.query, {
			parentRef: { tagName: 'SubNetwork', id: 'subnetwork' },
			childTag: 'ConnectedAP',
		})
		const scope = { ...read, constraints: [...read.constraints, DESCRIPTION_KEY] }
		expect(
			placementViolation({ scope, tagName: 'ConnectedAP', candidate: testCase.candidate }),
		).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
