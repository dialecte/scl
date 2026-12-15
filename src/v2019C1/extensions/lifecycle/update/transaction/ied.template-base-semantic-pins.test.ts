import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import basePtrc1 from './fixtures/icd-p1-version-1-ptrc1-holding-an-unbound-input.xml?raw'
import icdXcbrTypeGainingDo from './fixtures/icd-p1-version-2-setting-2-xcbr-type-gaining-a-do.xml?raw'
import icdWithoutPtrc1 from './fixtures/icd-p1-version-2-without-ptrc1.xml?raw'
import icdWithoutXcbr1 from './fixtures/icd-p1-version-2-without-xcbr1-ds1-and-gcb1.xml?raw'
import projectPtrc1Bound from './fixtures/project-west-with-bay1-p1-ptrc1-holding-a-bound-input.xml?raw'
import projectXcbrForked from './fixtures/project-west-with-bay1-p1-xcbr-type-forked-without-lgos2.xml?raw'
import { textItems } from './ied-not-permitted-test-steps'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { TextItem } from './ied-not-permitted-test-steps.types'
import type { RecordedGroup } from './ied.template-base-semantic-pins.test.types'
import type { Scl } from '@/v2019C1/config'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const IN_BAY1_P1 = '//default:IED[@name="BAY1_P1"]'

type PinCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	/** The groups of the report as the lot base lists them: change, tag, what it waits for, the element it names. */
	expectedGroups: RecordedGroup[]
	expectedTexts: TextItem[]
	/** The attribute changes of the types of the report, by name. */
	expectedTypeChanges: string[]
}

// What an update lists and writes of the removal of a logical node, of a data set and a control block with it, and of a
// type the project forked, as it did before values were compared by what they mean: the record the new rules keep.
describe('tx.lifecycle.apply - the removals and the forked type left as they were', () => {
	const testCases: SclTest.TestCases<PinCase> = {
		'XCBR1 type forked by the project, version 2 giving the type a data object (pin)': {
			sourceXml: icdXcbrTypeGainingDo,
			targetXml: projectXcbrForked,
			baseXml: baseP1,
			expectedGroups: [
				{ change: 'modified', tagName: 'LN', requiresDecision: undefined, identity: 'Q0|XCBR|1|' },
			],
			expectedTexts: [{ list: 'written', before: '1', after: '2', base: '1' }],
			expectedTypeChanges: ['lnType'],
			expectedQueries: [
				`${IN_BAY1_P1}//default:LN[@lnClass="XCBR"]//default:DAI[@name="setting"][default:Val="2"]`,
			],
		},
		'XCBR1 type forked by the project, version 2 without XCBR1, DS1 and gcb1 (pin)': {
			sourceXml: icdWithoutXcbr1,
			targetXml: projectXcbrForked,
			baseXml: baseP1,
			expectedGroups: [
				{ change: 'removed', tagName: 'DataSet', requiresDecision: undefined, identity: '|||DS1' },
				{
					change: 'removed',
					tagName: 'GSEControl',
					requiresDecision: undefined,
					identity: '|||gcb1',
				},
				{ change: 'removed', tagName: 'LN', requiresDecision: undefined, identity: 'Q0|XCBR|1|' },
			],
			expectedTexts: [],
			expectedTypeChanges: [],
			expectedQueries: [`${IN_BAY1_P1}//default:LN[@lnClass="PTRC"]`],
			unexpectedQueries: [
				`${IN_BAY1_P1}//default:LN[@lnClass="XCBR"]`,
				`${IN_BAY1_P1}//default:DataSet[@name="DS1"]`,
				`${IN_BAY1_P1}//default:GSEControl[@name="gcb1"]`,
			],
		},
		'PTRC1 holding a bound input, version 2 without PTRC1 (pin)': {
			sourceXml: icdWithoutPtrc1,
			targetXml: projectPtrc1Bound,
			baseXml: basePtrc1,
			expectedGroups: [
				{ change: 'removed', tagName: 'LN', requiresDecision: undefined, identity: '|PTRC|1|' },
				{ change: 'removed', tagName: 'LN', requiresDecision: undefined, identity: '|LGOS|2|' },
			],
			expectedTexts: [],
			expectedTypeChanges: [],
			expectedQueries: [`${IN_BAY1_P1}//default:LN[@lnClass="XCBR"]`],
			unexpectedQueries: [
				`${IN_BAY1_P1}//default:LN[@lnClass="PTRC"]`,
				`${IN_BAY1_P1}//default:LN[@lnClass="LGOS"][@inst="2"]`,
			],
		},
	}

	function typeChangeNames(node: DiffNode): string[] {
		return [
			...(node.typeChanges ?? []).map((change) => change.name),
			...node.children.flatMap(typeChangeNames),
		]
	}

	async function recordedGroups(params: {
		report: DiffReport
		sourceQuery: Awaited<ReturnType<typeof templateBaseUpdate>>['sourceQuery']
		targetQuery: NonNullable<SclTest.ActParams<PinCase>['target']>['query']
	}): Promise<RecordedGroup[]> {
		const { report, sourceQuery, targetQuery } = params
		return Promise.all(
			report.instances
				.flatMap((instance) => instance.groups)
				.map(async function recordOf(group): Promise<RecordedGroup> {
					const { primary } = group
					const ref = primary.instanceRef ?? primary.sourceRef
					const query = primary.instanceRef ? targetQuery : sourceQuery
					const attributes = ref ? await query.any.getAttributes(ref as never) : {}
					const named = ['prefix', 'lnClass', 'inst', 'name']
						.map((name) => (attributes as Record<string, string | undefined>)[name] ?? '')
						.join('|')
					return {
						change: group.change,
						tagName: primary.tagName,
						requiresDecision: group.requiresDecision,
						identity: named,
					}
				}),
		)
	}

	async function act(params: SclTest.ActParams<PinCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const recorded = await recordedGroups({
			report,
			sourceQuery: lifecycle.sourceQuery,
			targetQuery: target.query,
		})
		expect(recorded).toEqual(testCase.expectedGroups)
		expect(textItems(report)).toEqual(testCase.expectedTexts)
		expect(report.instances.flatMap((instance) => typeChangeNames(instance.tree))).toEqual(
			testCase.expectedTypeChanges,
		)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
