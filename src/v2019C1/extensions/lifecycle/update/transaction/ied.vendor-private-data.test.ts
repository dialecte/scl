import icdVersion2KeepingTheData from './fixtures/icd-p1-version-2-keeping-the-acme-private-data.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-revising-the-acme-private-data.xml?raw'
import projectWest from './fixtures/project-west-with-bay1-p1-holding-acme-private-data.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

const LD0 = '//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]'
const PARAM = '*[local-name()="Config"]/*[local-name()="Param"]'

// What version 2 does to the vendor's private data of BAY1_P1, whatever else it changes: the IED's note dropped, the
// logical device's kept; the second of two channels revised, in place; an empty flag with a source added on LLN0; a
// map of two entries added as one wrapper; the configuration of Q0XCBR1 replaced (one parameter dropped); the mark of
// another tool on LLN0 left as it is.
const BAY1_P1_REVISED = [
	`${LD0}/default:Private[@type="ACME-NOTE"][.="ld note"]`,
	`${LD0}//default:LN0/default:Private[@type="OTHER-TOOL-MARK"][.="kept"]`,
	`${LD0}//default:LN0/default:Private[@type="ACME-FLAG"][@source="p1-flags.xml"]`,
	`${LD0}[count(default:Private[@type="ACME-CHANNEL"])=2]/default:Private[@type="ACME-CHANNEL"][1][.="ch1"]`,
	`${LD0}/default:Private[@type="ACME-CHANNEL"][2][.="ch2 rev"]`,
	`${LD0}/default:Private[@type="ACME-MAP"][count(*[local-name()="Entry"])=2]/*[local-name()="Entry"][@key="a"]/following-sibling::*[local-name()="Entry"][@key="b"]`,
	`${LD0}//default:LN[@lnClass="XCBR"][count(default:Private[@type="ACME-CONFIG"])=1]/default:Private[@type="ACME-CONFIG"][count(${PARAM})=1]/${PARAM}[@name="t"][@value="20"]`,
]
const BAY1_P1_REVISED_UNEXPECTED = [
	'//default:IED[@name="BAY1_P1"]/default:Private[@type="ACME-NOTE"]',
	`//default:IED[@name="BAY1_P1"]//${PARAM}[@name="u"]`,
]

describe('query.lifecycle.report - the vendor private data a new version of the ICD revises', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'version 2 dropping, adding, revising and keeping private data → each wrapper listed once, twins said':
			{
				// P: 7 wrappers of the vendor's types and a mark of another tool; V2 drops 1, adds 2, revises 2
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expected: {
					privates: [
						'added',
						'added',
						'modified: content replaced',
						'modified: ch2 -> ch2 rev (twin)',
						'removed',
						'unchanged (twin)',
						'unchanged',
					],
					warnings: [
						'identical-elements-paired-in-order',
						'identical-elements-paired-in-order',
						'keys-paired',
					],
				},
			},
		'version 2 keeping the private data of version 1, laid out otherwise → nothing listed, the IED note kept':
			{
				// the same wrappers; the IED's note is the same too
				sourceXml: icdVersion2KeepingTheData,
				targetXml: projectWest,
				expected: {
					privates: ['unchanged', 'unchanged', 'unchanged', 'unchanged (twin)', 'unchanged (twin)'],
					warnings: [
						'identical-elements-paired-in-order',
						'identical-elements-paired-in-order',
						'keys-paired',
					],
				},
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		const privates = report.instances
			.flatMap((instance) => nodesOf(instance.tree))
			.filter((node) => node.tagName === 'Private')
			.map(describeNode)
			.sort()
		expect({
			privates,
			warnings: (report.warnings ?? []).map((warning) => warning.code).sort(),
		}).toEqual({
			privates: [...testCase.expected.privates].sort(),
			warnings: testCase.expected.warnings,
		})
		const inside = report.instances
			.flatMap((instance) => nodesOf(instance.tree))
			.filter((node) => node.tagName === 'Param' || node.tagName === 'Entry')
		expect(inside).toEqual([])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('tx.lifecycle.apply - the vendor private data a new version of the ICD revises, every group accepted', () => {
	const testCases: SclTest.TestCases = {
		'version 2 → the dropped wrapper of the device removed, the added ones written, the revised ones replaced in place, another tool s mark kept':
			{
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: BAY1_P1_REVISED,
				unexpectedQueries: BAY1_P1_REVISED_UNEXPECTED,
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroup({ report, decision: 'accept' }) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.apply - the vendor private data a new version of the ICD revises, every group skipped', () => {
	const testCases: SclTest.TestCases = {
		'version 2 → the project keeps the IED note, the configuration as it was, no flag and no map': {
			sourceXml: icdVersion2,
			targetXml: projectWest,
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]/default:Private[@type="ACME-NOTE"][.="v1 note"]',
				`//default:IED[@name="BAY1_P1"]//${PARAM}[@name="u"][@value="1"]`,
				`${LD0}/default:Private[@type="ACME-CHANNEL"][2][.="ch2"]`,
			],
			unexpectedQueries: [
				`${LD0}//default:Private[@type="ACME-FLAG"]`,
				`${LD0}/default:Private[@type="ACME-MAP"]`,
			],
		},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroup({ report, decision: 'skip' }) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.update.ied - the vendor private data a new version of the ICD revises, no report', () => {
	const testCases: SclTest.TestCases = {
		'version 2, no report → the same private data as an accepted report': {
			sourceXml: icdVersion2,
			targetXml: projectWest,
			expectedQueries: BAY1_P1_REVISED,
			unexpectedQueries: BAY1_P1_REVISED_UNEXPECTED,
		},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance } = await updateOf({
			project,
			target,
			sourceXml: testCase.sourceXml,
		})
		await target.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery,
				iedRef: ref,
				anchor,
				fileType: 'ICD',
				targetInstance,
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type ReportCase = SclTest.BaseXmlTestCase & {
	/** The wrappers the report lists, `<change>`, with what changed in them. */
	expected: { privates: string[]; warnings: string[] }
}

/** The update of BAY1_P1 from the case's ICD, imported as P1.icd. */
async function updateOf(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
}) {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return { verb: 'ied', sourceQuery, ref, anchor, targetInstance: BAY1_P1 } as const
}

/** A node and every node under it. */
function nodesOf(node: DiffNode): DiffNode[] {
	return [node, ...node.children.flatMap(nodesOf)]
}

/** What a wrapper's node says: its change, what changed in it, and whether it was paired among twins. */
function describeNode(node: DiffNode): string {
	const what = node.contentReplaced
		? ': content replaced'
		: node.textChange
			? `: ${node.textChange.before} -> ${node.textChange.after}`
			: ''
	return `${node.change}${what}${node.pairedAmongTwins ? ' (twin)' : ''}`
}

/** The same decision on every group of the report. */
function everyGroup(params: { report: DiffReport; decision: 'accept' | 'skip' }): DecisionMap {
	return new Map(
		params.report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, params.decision] as const),
	)
}
