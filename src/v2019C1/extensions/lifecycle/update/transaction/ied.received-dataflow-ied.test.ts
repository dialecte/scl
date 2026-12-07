import templateWithoutGoose from '../../engine/fixtures/deleted-data/breaker-template-without-goose.xml?raw'
import isdTemplateThird from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-sending-lphd.xml?raw'
import projectNorthWithAReceivedDataflowSub1 from './fixtures/project-north-with-bcu1-of-another-project-and-a-received-dataflow-sub1-subscribing-to-it.xml?raw'
import projectWithABreakerOfAnotherProject from './fixtures/project-with-a-breaker-of-another-project-subscribed-to-by-a-received-dataflow-ied.xml?raw'

import { describe, expect } from 'vitest'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readDiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { OtherIedImpact } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type ImpactCase = SclTest.BaseXmlTestCase & {
	/** What the report lists accepting would change in SUB1, in order. */
	impacts: Pick<OtherIedImpact, 'ied' | 'effect' | 'kept'>[]
}

// project-north-with-bcu1-of-another-project-and-a-received-dataflow-sub1-subscribing-to-it.xml: BCU1 and SUB1 belong
// to OtherProject; SUB1 holds the dataflow right. Losing its subscription clears only the control block an input of
// SUB1 names: its source keeps naming BCU1, an IED of another project, no dataflow action of this project. The report
// lists that write kept (`eng-right-dataflow`), no decision waiting on it; removing an input is one, listed to decide.
describe('query.lifecycle.report - an S-IED update listing what it leaves in a received dataflow IED', () => {
	const testCases: SclTest.TestCases<ImpactCase> = {
		"the third revision no longer sending CSWI1.Pos in PositionGoose, SUB1 subscribing to it → the lost subscription listed kept, the trip input's removal to decide":
			{
				sourceXml: isdTemplateThird,
				targetXml: projectNorthWithAReceivedDataflowSub1,
				impacts: [
					{ ied: 'SUB1', effect: 'deleted' },
					{ ied: 'SUB1', effect: 'cleared', kept: 'eng-right-dataflow' },
				],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ImpactCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOfBcu1({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		expect(
			(report.otherIedImpacts ?? []).map(({ ied, effect, kept }) => ({
				ied,
				effect,
				...(kept ? { kept } : {}),
			})),
		).toEqual(testCase.impacts)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Every group accepted, the update is written in BCU1; SUB1's input losing PositionGoose keeps its control block: the
// clearing is left as it is.
describe('tx.lifecycle.apply - an S-IED update leaving a lost subscription of a received dataflow IED as it is', () => {
	const testCases: SclTest.TestCases = {
		'the third revision, every group accepted, SUB1 subscribing to CSWI1.Pos through PositionGoose → that input keeps its control block':
			{
				sourceXml: isdTemplateThird,
				targetXml: projectNorthWithAReceivedDataflowSub1,
				expectedQueries: [
					'//default:IED[@name="SUB1"]//default:ExtRef[@uuid="c0000000-0000-4000-8000-000000000007"][@srcCBName="PositionGoose"][@srcCBUuid="b0000000-0000-4000-8000-000000000033"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOfBcu1({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		const groups = report.instances.flatMap((instance) => instance.groups)
		const decisions = new Map(groups.map((group) => [group.id, 'accept'] as const))
		await target.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// project-with-a-breaker-of-another-project-subscribed-to-by-a-received-dataflow-ied.xml: IED7 and IED8 belong to
// OtherProject; IED8 holds the dataflow right and names IED7's breaker Pos.q through its GOOSE. The template has no
// GOOSE control block: clearing the control block IED8's input names keeps its source naming IED7, no dataflow action
// of this project. The removing group lists it kept (`eng-right-dataflow`), no decision of its own.
describe('diff - an input of a received dataflow IED naming a control block the update removes is listed kept', () => {
	const testCases: SclTest.TestCases = {
		"the template drops the GOOSE control block → IED8's input listed kept, its control block cleared":
			{
				sourceXml: templateWithoutGoose,
				targetXml: projectWithABreakerOfAnotherProject,
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await diff({
			sourceQuery: source.query,
			targetQuery: target.query,
			sourceRootRef: { tagName: 'IED', id: 'ied-s' } as Scl.Ref<'IED'>,
			instanceRootRef: { tagName: 'IED', id: 'ied-t' } as Scl.Ref<'IED'>,
			diffPolicy: readDiffPolicy({}),
		})
		expect(
			report.groups.flatMap((group) =>
				(group.sideEffects ?? []).flatMap((sideEffect) =>
					sideEffect.kept
						? [
								`${sideEffect.element.tagName}:${sideEffect.element.id} ${sideEffect.effect} ${sideEffect.kept}`,
							]
						: [],
				),
			),
		).toEqual(['ExtRef:ext8 cleared eng-right-dataflow'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The update of BCU1 from the template ISD given, read from its own document. */
async function updateOfBcu1(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: { query: Core.Query<Config> }
	sourceXml: string
}) {
	const { project, target, sourceXml } = params
	const imported = await project.importFile(
		new File([sourceXml], 'BCU_Template.isd', { type: 'text/xml' }),
	)
	const sourceQuery = project.openDocument(imported.documentId).query
	const ref = await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' })
	const root = await target.query.getRoot()
	const targetInstance = await iedNamed({ query: target.query, name: 'BCU1' })
	return {
		verb: 'ied',
		sourceQuery,
		ref,
		anchor: { tagName: 'SCL', id: root.id } as Scl.Ref<'SCL'>,
		scenario: 'template',
		targetInstance,
	} as const
}

/** The IED of a document named so. */
async function iedNamed(params: {
	query: Core.Query<Config>
	name: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.name },
	})
	if (!ied) throw new Error(`no IED ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}
