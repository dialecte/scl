import anotherXml from '../integration/copy/fixtures/another-scd-of-the-project.xml?raw'
import iedsXml from '../integration/copy/fixtures/ieds-to-copy.scd.xml?raw'
import { planIedCopy } from './plan-ied-copy'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedCopyPlan, PlanIedCopyParams } from './plan-ied-copy.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes P2's gcb1 (one input with an internal address, one without), supervises it with an
// LGOS and has an output naming P2; P2 publishes gcb1 (listing P1), rcb1 (a client P1), subscribes P9 and P8, holds an
// association with P1 and supervises its own gcb1; P6 subscribes its own gcb6. another-scd-of-the-project.xml holds P9
// (the same uuid) and P3, no P2, P1 or P8.

const SCL_ROOT = { tagName: 'SCL', id: 'project' } as const satisfies Scl.Ref<'SCL'>
function ied(id: string): Scl.Ref<'IED'> {
	return { tagName: 'IED', id }
}

// What a copy of an IED does with each kind of reference it carries, by the family it is, whether the IED it names is
// inside the copy, in the project the copy lands in, or not there, and what the consumer decided.
describe('planIedCopy - the references of a copy beside the IED', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		ref: Scl.Ref<'IED'>
		decisions?: PlanIedCopyParams['decisions']
		expectedName: string
		expected: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// P1 names P2 through an input, an output and a supervision
		'P1 copied beside itself, no decision → its links with P2 dropped (inputs, outputs, supervision reduced)':
			{
				sourceXml: iedsXml,
				ref: ied('p1'),
				expectedName: 'P1_1',
				expected: ['input:present:reduce', 'output:present:reduce', 'supervision:absent:reduce'],
			},
		// P1 subscribes to P2 (GOOSE, report and a logical node input) in both directions of the fixture
		'P1 copied beside itself, inputs and outputs kept → its links with P2 kept': {
			sourceXml: iedsXml,
			ref: ied('p1'),
			decisions: new Map([
				['outside-references:input', 'accept'],
				['outside-references:output', 'accept'],
			]),
			expectedName: 'P1_1',
			expected: ['input:present:keep', 'output:present:keep', 'supervision:absent:keep'],
		},
		// P2 lists P1 on its blocks, holds an association with it, subscribes P9 and P8 and supervises its own gcb1
		'P2 copied beside itself → the subscribers of its blocks left out, its association kept, its inputs dropped':
			{
				sourceXml: iedsXml,
				ref: ied('p2'),
				expectedName: 'P2_1',
				expected: [
					'association:present:keep',
					'client-list:present:remove',
					'input:present:reduce',
					'supervision:inside:keep',
				],
			},
		// P6 subscribes its own gcb6
		'P6 copied beside itself → its own input kept, naming the copy': {
			sourceXml: iedsXml,
			ref: ied('p6'),
			expectedName: 'P6_1',
			expected: ['client-list:inside:keep', 'input:inside:keep'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const plan = planIedCopy(source.query, {
			sourceQuery: source.query,
			copySource: 'same-document',
			ref: testCase.ref,
			anchor: SCL_ROOT,
			decisions: testCase.decisions,
		}).then(describePlan)
		await expect(plan).resolves.toEqual({
			name: testCase.expectedName,
			references: testCase.expected,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The same copy into another document: an IED the target holds is `present`, one it lacks `absent`.
describe('planIedCopy - the references of a copy into another document', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		ref: Scl.Ref<'IED'>
		expectedName: string
		expected: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// the target holds P9 (the same uuid) and P3, no P2, P1 or P8
		'P2 copied into another document → the input from the P9 it holds reduced, the one from P8 it lacks reduced, the listed IEDs left out':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				ref: ied('p2'),
				expectedName: 'P2',
				expected: [
					'association:absent:keep-listed',
					'client-list:absent:remove',
					'input:absent:reduce',
					'input:present:reduce',
					'supervision:inside:keep',
				],
			},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const plan = planIedCopy(target.query, {
			sourceQuery: source.query,
			copySource: 'other-document',
			ref: testCase.ref,
			anchor: { tagName: 'SCL', id: 'target' },
		}).then(describePlan)
		await expect(plan).resolves.toEqual({
			name: testCase.expectedName,
			references: testCase.expected,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The plan as the cases compare it: the name, and each kind of reference `family:class:action` once, sorted. */
function describePlan(plan: IedCopyPlan): { name: string; references: string[] } {
	return {
		name: plan.name,
		references: [
			...new Set(
				plan.references.map(
					({ family, class: classification, action }) => `${family}:${classification}:${action}`,
				),
			),
		].sort(),
	}
}
