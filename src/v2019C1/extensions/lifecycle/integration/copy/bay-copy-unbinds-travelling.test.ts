import { ref } from './copy-helpers'
import lnodesXml from './fixtures/a-bay-holding-bound-lnodes.xml?raw'

import { describe, expect } from 'vitest'

import { planCopyUnbinds } from '@/v2019C1/extensions/lifecycle/copy'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// a-bay-holding-bound-lnodes.xml: B1 holds ln-bay, ln-eq and ln-node bound to P1, and ln-fn bound to and specified on S_IED.

// The LNodes of a copy are released from the IEDs that do not travel with it; one bound to an IED that travels stays bound.
describe('planCopyUnbinds - the IEDs that travel with the copy', () => {
	type TravellingCase = SclTest.BaseXmlTestCase & { travelling: string[]; expected: string[] }

	const testCases: SclTest.TestCases<TravellingCase> = {
		// four logical nodes: three bound to P1, one to S_IED
		'P1 travels → only the logical node of S_IED released': {
			sourceXml: lnodesXml,
			travelling: ['P1'],
			expected: ['ln-fn'],
		},
		// four logical nodes: three bound to P1, one to S_IED
		'S_IED travels → the three logical nodes of P1 released': {
			sourceXml: lnodesXml,
			travelling: ['S_IED'],
			expected: ['ln-bay', 'ln-eq', 'ln-node'],
		},
		'P1 and S_IED travel → nothing released': {
			sourceXml: lnodesXml,
			travelling: ['P1', 'S_IED'],
			expected: [],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TravellingCase>): Promise<void> {
		const tree = await source.query.any.getTree(ref('Bay', 'b1'))
		const unbinds = planCopyUnbinds({
			trees: tree ? [tree] : [],
			travellingIeds: new Set(testCase.travelling),
		})
		expect(unbinds.map((unbind) => unbind.lnode.element.id).sort()).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
