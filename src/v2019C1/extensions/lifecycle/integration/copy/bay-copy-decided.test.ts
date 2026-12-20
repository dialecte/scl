import { describeKeptReferenceGroups } from './bay-copy-helpers'
import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, copyTarget } from './copy-helpers'
import busbarXml from './fixtures/a-bay-linked-to-a-busbar.xml?raw'
import bayXml from './fixtures/a-bay-to-copy.xml?raw'
import { decideFamilies } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-to-copy.xml: S1/VL1/B1 holds the nodes L1 (uuid n1) and L2 (uuid n2), the breaker QA1 whose terminals t1 and t2 name
// them, and F1. a-bay-linked-to-a-busbar.xml: B1's t2, t-tw and np name W1 of B0.

/** The consumer types a name for the copied Bay in the report's group placing it. */
function typeTheName(name: string): (report: DiffReport) => DecisionMap {
	return function decideTheName(report) {
		const group = report.instances
			.flatMap((instance) => instance.groups)
			.find((candidate) => candidate.primary.tagName === 'Bay' && candidate.change === 'added')
		return new Map(group ? [[group.id, { action: 'accept' as const, values: { name } }]] : [])
	}
}

// A name the consumer types for the copy is the name written, and what the copy holds follows it.
describe('bay copy - a name the consumer types', () => {
	type TypedCase = SclTest.BaseXmlTestCase & { name: string }

	const testCases: SclTest.TestCases<TypedCase> = {
		// B1 beside itself: the proposed name would be B1_1, the consumer types B7
		'B1 beside itself, the consumer types B7 → B7 written with its node pathed S1/VL1/B7/L1': {
			sourceXml: bayXml,
			name: 'B7',
			expectedQueries: [
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B7"]/default:ConnectivityNode[@name="L1"][@pathName="S1/VL1/B7/L1"]',
				'//default:Bay[@name="B7"]//default:Terminal[@name="T1"][@connectivityNode="S1/VL1/B7/L1"][@bayName="B7"]',
			],
			unexpectedQueries: ['//default:Bay[@name="B1_1"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TypedCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({ document: source, copy: B1_IN_VL1, decide: typeTheName(testCase.name) }),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The name of the element a node of the effective report says the apply wrote for it, `none` when it names nothing. */
async function describeWrittenFor(params: {
	query: { any: { getRecords: (refs: Scl.Ref<Scl.ElementsOf>[]) => Promise<unknown[]> } }
	node: DiffNode
}): Promise<string> {
	const { query, node } = params
	if (!node.appliedRef) return `${node.tagName} -> none`
	const [record] = (await query.any.getRecords([node.appliedRef as Scl.Ref<Scl.ElementsOf>])) as ({
		attributes: readonly { name: string; value: unknown }[]
	} | null)[]
	if (!record) return `${node.tagName} -> stale`
	const name = record.attributes.find((attribute) => attribute.name === 'name')?.value
	return `${node.tagName} -> ${String(name)}`
}

// The apply returns the report as written: the group placing the Bay names the Bay written, and no node names an element
// the apply deleted.
describe('bay copy - the effective report, each node saying what the apply wrote', () => {
	type EffectiveCase = SclTest.BaseXmlTestCase & {
		copy: SsdCopyCase
		decide?: (report: DiffReport) => DecisionMap
		listed: string[]
		expected: string[]
	}

	const testCases: SclTest.TestCases<EffectiveCase> = {
		// the Bay group's primary is the Bay written
		'B1 beside itself → the group placing the Bay names B1_1, no node names a deleted element': {
			sourceXml: bayXml,
			copy: B1_IN_VL1,
			listed: [],
			expected: ['Bay -> B1_1'],
		},
		// t2, t-tw and np name W1 of B0: Drop deletes them, nothing says they were written
		'B1 beside itself, terminal-node dropped → the Bay names B1_1 and no node names a terminal the drop deleted':
			{
				sourceXml: busbarXml,
				copy: B1_IN_VL1,
				decide: decideFamilies({ 'terminal-node': 'skip' }),
				listed: [
					'outside-references:terminal-node accept: np -> w1 deleted, t-tw -> w1 deleted, t2 -> w1 deleted',
				],
				expected: ['Bay -> B1_1'],
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<EffectiveCase>): Promise<void> {
		const target = copyTarget({ sourceQuery: source.query, copy: testCase.copy })
		const report = await source.query.lifecycle.report(target)
		// the groups of references the report lists are the ones the consumer decides
		expect(describeKeptReferenceGroups(report)).toEqual(testCase.listed)
		let written: string[] = []
		await source.transaction(async function applyTheCopy(tx) {
			const applied = await tx.lifecycle.apply({
				...target,
				report,
				resolution: { decisions: testCase.decide?.(report) },
			})
			const groups = applied.report.instances.flatMap((instance) => instance.groups)
			const placed = groups.filter((group) => group.primary.tagName === 'Bay')
			written = await Promise.all(
				placed.map((group) => describeWrittenFor({ query: tx, node: group.primary })),
			)
			// a node naming an element the apply deleted is stale
			const everyNode = applied.report.instances.flatMap((instance) => collectNodes(instance.tree))
			const described = await Promise.all(
				everyNode.map((node) => describeWrittenFor({ query: tx, node })),
			)
			expect(described.filter((line) => line.endsWith('-> stale'))).toEqual([])
		})
		expect(written).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** A node and everything under it. */
function collectNodes(node: DiffNode): DiffNode[] {
	return [node, ...node.children.flatMap(collectNodes)]
}
