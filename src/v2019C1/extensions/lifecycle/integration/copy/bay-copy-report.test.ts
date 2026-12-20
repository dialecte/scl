import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, reportCopy } from './copy-helpers'
import sharedXml from './fixtures/a-bay-holding-shared-elements.xml?raw'
import busbarXml from './fixtures/a-bay-linked-to-a-busbar.xml?raw'
import signallingXml from './fixtures/a-bay-signalling-outside.xml?raw'
import bayXml from './fixtures/a-bay-to-copy.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-to-copy.xml: S1/VL1/B1 holds L1, L2, QA1 and F1; B2 holds nothing.

// One pass tells what the copy writes and the apply writes it: the report lists the Bay as one added group, the key its
// name takes included, and no level around it: the copy is no placement of a template.
describe('bay copy - the report of the copy', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		expected: {
			groups: string[]
			keyTaken: string[]
			mappings: number
			templateInstances: number
			targetFileType: string | undefined
		}
	}

	const testCases: SclTest.TestCases<ReportedCase> = {
		// B1 under VL1: the name is taken by B1
		'B1 beside itself in VL1 → one added group, the Bay; B1_1 proposed; no level row, no template instance':
			{
				sourceXml: bayXml,
				copy: B1_IN_VL1,
				expected: {
					groups: ['added Bay'],
					keyTaken: ['Bay uniqueChildNameInVoltageLevel name=B1 taken by Bay b1 → name=B1_1'],
					mappings: 0,
					templateInstances: 0,
					// a copy reads no type of the file it is placed from, as the ied copy
					targetFileType: undefined,
				},
				expectedQueries: ['//default:Bay[@name="B1_1"]'],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<ReportedCase>): Promise<SclTest.ActResult> {
		const reportedThenApplied = reportCopy({ document: source, copy: testCase.copy }).then(
			async function thenApply(report) {
				const applied = await applyCopy({ document: source, copy: testCase.copy })
				return { ...describeReport(report), applied }
			},
		)
		await expect(reportedThenApplied).resolves.toEqual({
			...testCase.expected,
			applied: 'committed',
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** What the report lists, read for a person: its groups, the keys taken, the level rows and the template instances. */
function describeReport(report: DiffReport): {
	groups: string[]
	keyTaken: string[]
	mappings: number
	templateInstances: number
	targetFileType: string | undefined
} {
	const groups = report.instances.flatMap((instance) => instance.groups)
	return {
		groups: groups.map((group) => `${group.change} ${group.primary.tagName}`).sort(),
		keyTaken: groups.flatMap(function takenOf(group) {
			const taken = group.keyTaken
			if (!taken) return []
			return [
				`${group.primary.tagName} ${taken.constraint} ${describeValues(taken.values)} taken by ${taken.takenBy.tagName} ${taken.takenBy.id} → ${describeValues(taken.proposed)}`,
			]
		}),
		mappings: report.mappings.length,
		templateInstances: report.templateInstances.length,
		targetFileType: report.target?.fileType,
	}
}

function describeValues(values: Readonly<Record<string, string>>): string {
	return Object.entries(values)
		.map(([field, value]) => `${field}=${value}`)
		.join(' ')
}

type GroupsCase = SclTest.BaseXmlTestCase & { copy: CopyCase; mustList: string }

// No group id repeats in a report (H16): the groups of references and the group placing the Bay are told once each.
describe('bay copy - the groups of the report, each told once', () => {
	const testCases: SclTest.TestCases<GroupsCase> = {
		// t2, t-tw and np name W1 of B0: one terminal-node group
		'B1 beside itself, the busbar bay → each group id once, the terminal-node group among them': {
			sourceXml: busbarXml,
			copy: B1_IN_VL1,
			mustList: 'outside-references:terminal-node',
		},
		// EQ1 and F7 hold a Block input, F7 an Open output, all naming ln8 of B2
		'B1 beside itself, the signalling bay → each group id once, the source-signal group among them':
			{
				sourceXml: signallingXml,
				copy: B1_IN_VL1,
				mustList: 'outside-references:source-signal',
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<GroupsCase>): Promise<void> {
		const report = await reportCopy({ document: source, copy: testCase.copy })
		const ids = report.instances.flatMap((instance) => instance.groups.map((group) => group.id))
		expect(ids).toContain(testCase.mustList)
		expect(ids).toEqual([...new Set(ids)])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// a-bay-holding-shared-elements.xml: VL1 holds the Variable V9 applying to F1 of B1.

// A Function inside the Bay rides the Bay's group, so a Variable applying to it is a companion of that group.
describe('bay copy - the satellites of a Function inside the Bay', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'B1 beside itself, V9 applying to F1 of B1 → V9 listed once, a companion of the group placing the Bay':
			{
				sourceXml: sharedXml,
			},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const report = await reportCopy({ document: source, copy: B1_IN_VL1 })
		const companions = report.instances
			.flatMap((instance) => instance.groups)
			.flatMap((group) =>
				group.companions.map(
					(node) =>
						`${group.primary.tagName} ${group.primary.sourceRef?.id}: ${node.tagName} ${node.sourceRef?.id}`,
				),
			)
		expect(companions.filter((line) => line.includes('Variable'))).toEqual(['Bay b1: Variable v9'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
