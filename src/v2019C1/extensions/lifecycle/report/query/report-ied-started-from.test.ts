import icdVersion2 from '../../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWest from '../../update/transaction/fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

type ReportCase = SclTest.BaseXmlTestCase & { expected: unknown }

// BAY1_P1 was placed from version 1 of the ICD (no uuid in the file): version 2, imported anew, pairs with it by the
// elements' keys under the IED the update starts from.
describe('query.lifecycle.report - the IED an update from an ICD with no uuids starts from', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'version 2, from BAY1_P1 → its instance started from BAY1_P1, the IED itself never removed': {
			// version 2 carries no uuid; BAY1_P1's lineages name a version 1 import's
			sourceXml: icdVersion2,
			targetXml: projectWest,
			expected: { root: 'bay1-p1', correlation: 'started-from', iedChange: 'modified' },
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportOfBay1({ project, target, sourceXml: testCase.sourceXml })
		const [instance] = report.instances
		expect({
			root: instance?.rootRef?.id,
			correlation: instance?.correlation,
			iedChange: instance?.tree.change,
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The access point BAY1_P1 holds is the one version 2 connects: its connection, unchanged, is no change.
describe('query.lifecycle.report - the connection of an IED updated from an ICD with no uuids', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'version 2 connecting AP1 as version 1 did, from BAY1_P1 → no Communication element listed changed':
			{
				// version 2 connects TEMPLATE AP1 on W1; BAY1_P1's AP1 is connected there, addressed 10.0.1.1
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expected: [],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportOfBay1({ project, target, sourceXml: testCase.sourceXml })
		const communication = report.instances
			.flatMap((instance) => instance.groups)
			.flatMap((group) => [group.primary, ...group.companions])
			.flatMap(changedNodes)
			.filter((node) => ['SubNetwork', 'ConnectedAP', 'Address', 'P'].includes(node.tagName))
			.map((node) => `${node.change} ${node.tagName}`)
		expect(communication).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Every element of version 2 pairs by its key: the report says so once, not once per element.
describe('query.lifecycle.report - the key pairings of an update from an ICD with no uuids', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'version 2, from BAY1_P1 → one keys-paired warning, no warning per element': {
			// every uuid-bearing element of BAY1_P1 version 2 holds pairs by its key: AP1, LD0, LLN0, DS1, gcb1, Q0XCBR1, LGOS1
			sourceXml: icdVersion2,
			targetXml: projectWest,
			// AccessPoint, LDevice, LN0, DS1, gcb1, Q0XCBR1, LGOS1
			expected: [{ code: 'keys-paired', count: 7, twins: [] }],
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportOfBay1({ project, target, sourceXml: testCase.sourceXml })
		const pairings = (report.warnings ?? []).filter((warning) =>
			['keys-paired', 'element-paired-by-key', 'identical-elements-paired-in-order'].includes(
				warning.code,
			),
		)
		expect(pairings).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The report of BAY1_P1 updated from the case's ICD, imported as P1.icd. */
async function reportOfBay1(params: {
	project: SclTest.ActParams<ReportCase>['project']
	target: NonNullable<SclTest.ActParams<ReportCase>['target']>
	sourceXml: string
}): Promise<DiffReport> {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return target.query.lifecycle
		.report({
			verb: 'ied',
			sourceQuery,
			ref,
			anchor,
			targetInstance: { tagName: 'IED', id: 'bay1-p1' },
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the report was refused: ${String(error)}`)
		})
}

/** A node and those below it that the report lists as a change. */
function changedNodes(node: DiffNode): DiffNode[] {
	const own = node.change === 'unchanged' ? [] : [node]
	return [...own, ...node.children.flatMap(changedNodes)]
}
