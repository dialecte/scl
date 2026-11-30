import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import isdTemplateThird from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-sending-lphd.xml?raw'
import projectNorthWithAFixSub1 from './fixtures/project-north-with-bcu1-and-a-fix-sub1-subscribing-to-it.xml?raw'
import projectNorthWithAFixSub1TripAddressed from './fixtures/project-north-with-bcu1-and-a-fix-sub1-whose-trip-input-has-an-internal-address.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { OtherIedImpact } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type ImpactCase = SclTest.BaseXmlTestCase & {
	/** What the report lists accepting would change in SUB1, in order. */
	impacts: Pick<OtherIedImpact, 'ied' | 'effect' | 'kept'>[]
	/** The groups waiting for a decision: `<tag> <reason>`, sorted. */
	waiting: string[]
}

// SUB1 holds the fix engineering right (another project's IED): an IED update never writes it. What the update would
// change there is listed, kept (`eng-right-fix`), and waits for no decision.
describe('query.lifecycle.report - an S-IED update listing what it leaves in an IED with the fix engineering right', () => {
	const testCases: SclTest.TestCases<ImpactCase> = {
		'the revision dropping PTRC, the fix SUB1 naming PTRC1.Tr.general → that input listed kept, nothing waits for SUB1':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthWithAFixSub1,
				impacts: [{ ied: 'SUB1', effect: 'deleted', kept: 'eng-right-fix' }],
				waiting: [],
			},
		'the third revision no longer sending CSWI1.Pos in PositionGoose, the fix SUB1 subscribing to it → both inputs listed kept, nothing waits for SUB1':
			{
				sourceXml: isdTemplateThird,
				targetXml: projectNorthWithAFixSub1,
				impacts: [
					{ ied: 'SUB1', effect: 'deleted', kept: 'eng-right-fix' },
					{ ied: 'SUB1', effect: 'cleared', kept: 'eng-right-fix' },
				],
				waiting: [],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ImpactCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOfBcu1({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		expect(
			(report.otherIedImpacts ?? []).map(({ ied, effect, kept }) => ({ ied, effect, kept })),
		).toEqual(testCase.impacts)
		const groups = report.instances.flatMap((instance) => instance.groups)
		expect(
			groups
				.filter((group) => group.requiresDecision)
				.map((group) => `${group.primary.tagName} ${group.requiresDecision}`)
				.sort(),
		).toEqual(testCase.waiting)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Every group accepted, the update is written in BCU1 and SUB1 is left as it is: its inputs keep naming what the update
// removes.
describe('tx.lifecycle.apply - an S-IED update leaving an IED with the fix engineering right as it is', () => {
	const testCases: SclTest.TestCases = {
		'the revision dropping PTRC, every group accepted, the fix SUB1 naming PTRC1.Tr.general at TripIn → PTRC gone, that input unchanged':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthWithAFixSub1TripAddressed,
				allowInvalidOutput: {
					reason:
						'an IED with the fix engineering right is never written: its input keeps naming the removed PTRC',
					violations: [{ check: 'references', code: 'dangling' }],
				},
				expectedQueries: [
					'//default:IED[@name="BCU1"]//default:LN[@lnClass="RREC"]',
					'//default:IED[@name="SUB1"]//default:ExtRef[@uuid="c0000000-0000-4000-8000-000000000006"][@intAddr="TripIn"][@iedName="BCU1"][@lnClass="PTRC"][@lnUuid="b0000000-0000-4000-8000-000000000024"]',
				],
				unexpectedQueries: ['//default:IED[@name="BCU1"]//default:LN[@lnClass="PTRC"]'],
			},
		'the third revision, every group accepted, the fix SUB1 subscribing to CSWI1.Pos through PositionGoose → that input keeps its control block':
			{
				sourceXml: isdTemplateThird,
				targetXml: projectNorthWithAFixSub1,
				allowInvalidOutput: {
					reason:
						'an IED with the fix engineering right is never written: its trip input keeps naming the removed PTRC',
					violations: [{ check: 'references', code: 'dangling' }],
				},
				expectedQueries: [
					'//default:IED[@name="SUB1"]//default:ExtRef[@uuid="c0000000-0000-4000-8000-000000000007"][@srcCBName="PositionGoose"][@srcCBUuid="b0000000-0000-4000-8000-000000000033"]',
					'//default:IED[@name="SUB1"]//default:ExtRef[@uuid="c0000000-0000-4000-8000-000000000006"][@lnUuid="b0000000-0000-4000-8000-000000000024"]',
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
	return {
		verb: 'ied',
		sourceQuery,
		ref: await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' }),
		anchor: await projectRoot(target.query),
		scenario: 'template',
		targetInstance: await iedNamed({ query: target.query, name: 'BCU1' }),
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

/** The SCL root of a document. */
async function projectRoot(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const root = await query.getRoot()
	return { tagName: 'SCL', id: root.id }
}
