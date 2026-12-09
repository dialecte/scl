import sourceXml from '../integration/copy/fixtures/an-ied-naming-ieds-the-document-lacks.scd.xml?raw'
import { planIedCopy } from './plan-ied-copy'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedCopyPlan } from './plan-ied-copy.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// an-ied-naming-ieds-the-document-lacks.scd.xml: P1 has inputs from P9 (absent) and P2 (held), an output naming P9, a
// supervision of a block of P9 (absent) and one of gcb2 of P2 (held).

const SCL_ROOT = { tagName: 'SCL', id: 'project' } as const satisfies Scl.Ref<'SCL'>
const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }

// A binding naming an IED the document lacks is always reduced; a supervision of a block the document holds follows the
// group of inputs, one of a block it lacks is cleared.
describe('planIedCopy - the supervisions of a copy beside the IED', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		decisions?: Parameters<typeof planIedCopy>[1]['decisions']
		expected: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// nothing decided
		'P1 copied beside itself, no decision → every binding reduced, the supervision of a held block too':
			{
				sourceXml,
				expected: [
					'input:absent:reduce',
					'input:present:reduce',
					'output:absent:reduce',
					'supervision:absent:reduce',
					'supervision:present:reduce',
				],
			},
		// inputs kept
		'P1 copied beside itself, inputs kept → the supervision of a held block kept, the one of an absent block reduced':
			{
				sourceXml,
				decisions: new Map([['outside-references:input', 'accept']]),
				expected: [
					'input:absent:reduce',
					'input:present:keep',
					'output:absent:reduce',
					'supervision:absent:reduce',
					'supervision:present:keep',
				],
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const plan = planIedCopy(source.query, {
			sourceQuery: source.query,
			ref: P1,
			anchor: SCL_ROOT,
			decisions: testCase.decisions,
		}).then(describePlan)
		await expect(plan).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** Each kind of reference of the plan, `family:class:action` once, sorted. */
function describePlan(plan: IedCopyPlan): string[] {
	return [
		...new Set(
			plan.references.map(
				({ family, class: classification, action }) => `${family}:${classification}:${action}`,
			),
		),
	].sort()
}
