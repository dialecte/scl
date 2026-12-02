/// <reference types="vite/client" />

import IedWithUnboundInputAndAssociationXml from './fixtures/ied-with-unbound-input-and-association.xml?raw'
import { planReferences } from './plan-references'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ReferencePolicy } from './reference-closure.types'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & {
	policy: ReferencePolicy
	/** The records left out, exactly. */
	leftOut: string[]
	/** The warnings the plan holds, each equal to one warning, and no other. */
	warnings: Record<string, unknown>[]
}

/** Every reference of the closure kept as written: only what a case asks for changes. */
const KEEP_ALL: ReferencePolicy = {
	input: { inside: 'keep', present: 'keep', absent: 'keep' },
	output: { inside: 'keep', present: 'keep', absent: 'keep' },
	'client-list': { inside: 'keep', present: 'keep', absent: 'keep' },
	association: { inside: 'keep', present: 'keep', absent: 'keep' },
	supervision: { inside: 'keep', present: 'keep', absent: 'keep' },
}

const a = { tagName: 'IED', id: 'a' } as const

describe('planReferences - what a policy may leave out beyond bindings', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// A: an input naming nothing without an internal address, alone in its Inputs; one with an internal address in another Inputs
		'policy removing unbound inputs -> the input without internal address and its emptied Inputs left out, the one with an internal address kept':
			{
				sourceXml: IedWithUnboundInputAndAssociationXml,
				policy: { ...KEEP_ALL, input: { ...KEEP_ALL.input, unbound: 'remove' } },
				leftOut: ['extref-without-address', 'a-ln0-inputs'],
				warnings: [
					{ code: 'input-removed', source: { tagName: 'ExtRef', id: 'extref-without-address' } },
				],
			},
		// A: an association and a key distribution entry naming B, an IED outside the closure
		'policy removing associations naming B -> the association and the key distribution entry left out and listed':
			{
				sourceXml: IedWithUnboundInputAndAssociationXml,
				policy: {
					...KEEP_ALL,
					association: { inside: 'remove', present: 'remove', absent: 'remove' },
				},
				leftOut: ['association-b', 'kdc-b'],
				warnings: [
					{
						code: 'ied-reference-left-out',
						source: { tagName: 'Association', id: 'association-b' },
						iedName: 'B',
					},
					{ code: 'ied-reference-left-out', source: { tagName: 'KDC', id: 'kdc-b' }, iedName: 'B' },
				],
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		const planned = planReferences({
			roots: [{ ref: a, depth: 'whole' }],
			sourceQuery: source.query,
			destinationQuery: source.query,
			policy: testCase.policy,
		})
		await expect(planned.then((plan) => [...plan.leaveOut].sort())).resolves.toEqual(
			[...testCase.leftOut].sort(),
		)
		const { warnings } = await planned
		expect(warnings).toHaveLength(testCase.warnings.length)
		for (const warning of testCase.warnings) expect(warnings).toContainEqual(warning)
	}

	runSclTestCases.withoutExport<TestCase>({ testCases, act })
})
