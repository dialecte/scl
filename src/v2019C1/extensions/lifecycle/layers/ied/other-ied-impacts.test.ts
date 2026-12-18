import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectNorthWithSub1 from '../../integration/ied/fixtures/project-north-with-bcu1-and-sub1-subscribing-to-it.xml?raw'
import movingBayControl from '../../integration/moved/fixtures/isd-template-of-a-bay-controller-on-two-bays-revised-moving-bay-control-to-q02.xml?raw'
import projectWithBcu2Reading from '../../integration/moved/fixtures/project-north-with-bcu1-on-two-bays-and-bcu2-reading-bay-control.xml?raw'
import aBayTemplateWhoseS1SwapsPtoc1ForPdis1 from '../../report/query/fixtures/a-bay-template-whose-s1-swaps-ptoc-1-for-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedTwice from '../../report/query/fixtures/a-project-holding-the-bay-template-placed-twice.xml?raw'
import projectBcu2Bound from './fixtures/project-north-with-bcu2-and-an-lnode-bound-to-it.xml?raw'
import projectBcu2Specified from './fixtures/project-north-with-bcu2-and-an-lnode-specified-on-it.xml?raw'

import { describe, expect } from 'vitest'

import { listOtherIedImpacts } from '@/v2019C1/extensions/lifecycle/layers/ied/other-ied-impacts'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type ImpactCase = SclTest.BaseXmlTestCase & {
	/** The name of the other IED the impact lists; `iedRef` names the IED of the project of that name, none when it holds none. */
	iedName: string
	/** What the update does to the element of that IED. */
	effect: 'deleted' | 'renamed'
}

// What an update would change in another IED is listed with the name of that IED and, when the project holds it, its ref.
describe('query.lifecycle.report - the impact on another IED names that IED by its ref', () => {
	const testCases: SclTest.TestCases<ImpactCase> = {
		// project-north-with-bcu1-and-sub1-subscribing-to-it.xml: the input of SUB1 names PTRC1.Tr.general, the revision drops PTRC
		'the revision dropping PTRC, SUB1 naming PTRC1.Tr.general → the input of SUB1 deleted, iedRef naming SUB1':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthWithSub1,
				iedName: 'SUB1',
				effect: 'deleted',
			},
		// the LNode reading BayControl's CSWI1 names BCU2 in its specification (sIedName), and the project holds BCU2
		'BayControl moved, an LNode specified on BCU2 reading its CSWI1, BCU2 in the project → renamed, iedRef naming BCU2':
			{
				sourceXml: movingBayControl,
				targetXml: projectBcu2Specified,
				iedName: 'BCU2',
				effect: 'renamed',
			},
		// the same LNode bound by iedName
		'BayControl moved, an LNode bound to BCU2 reading its CSWI1, BCU2 in the project → renamed, iedRef naming BCU2':
			{
				sourceXml: movingBayControl,
				targetXml: projectBcu2Bound,
				iedName: 'BCU2',
				effect: 'renamed',
				allowIncoherentReferences:
					'the LNode names the logical node of BCU2 it is bound to, which this BCU2 does not hold',
			},
		// the project holds no BCU2: the name stays, no ref
		'BayControl moved, an LNode specified on BCU2, no BCU2 in the project → renamed, the name and no iedRef':
			{
				sourceXml: movingBayControl,
				targetXml: projectWithBcu2Reading,
				iedName: 'BCU2',
				effect: 'renamed',
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ImpactCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOfBcu1({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		const [held] = await target.query.findByAttributes({
			tagName: 'IED',
			attributes: { name: testCase.iedName },
		})
		const impacts = (report.otherIedImpacts ?? []).map((impact) => ({
			ied: impact.ied,
			iedRef: 'iedRef' in impact ? impact.iedRef : undefined,
			effect: impact.effect,
		}))
		expect(impacts).toEqual([
			{
				ied: testCase.iedName,
				iedRef: held && { tagName: 'IED', id: held.id },
				effect: testCase.effect,
			},
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type ReadsCase = SclTest.BaseXmlTestCase & {
	/** The most the IEDs of the project are read while the impacts of every instance are listed. */
	maxIedReads: number
}

// The IEDs of the project are read once for the report, whatever the number of copies the update cascades to.
describe('query.lifecycle.report - the impacts of an ssd update read the IEDs of the project once', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		// the template bay is placed twice: the report holds one instance per bay
		'a bay template placed twice, its S1 swapping PTOC 1 for PDIS 1 → at most one read of the IEDs':
			{
				sourceXml: aBayTemplateWhoseS1SwapsPtoc1ForPdis1,
				targetXml: aProjectHoldingTheBayTemplatePlacedTwice,
				maxIedReads: 1,
			},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<ReadsCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'ssd',
			sourceQuery: source.query,
			ref: { tagName: 'Bay', id: 'source-bay' },
			anchor: { tagName: 'VoltageLevel', id: 'project-voltage-level' },
			scenario: 'template',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const guard = createGuardReads(target.query)
		let iedReads = 0
		await listOtherIedImpacts(target.query, {
			report,
			verb: 'ssd',
			guard: {
				...guard,
				ieds: function countedIeds() {
					iedReads += 1
					return guard.ieds()
				},
			},
		})
		expect(report.instances.length).toBeGreaterThan(1)
		expect(iedReads).toBeLessThanOrEqual(testCase.maxIedReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The update of BCU1 from a revision of its template ISD. */
async function updateOfBcu1(params: {
	project: SclTest.ActParams<ImpactCase>['project']
	target: { query: Core.Query<Config> }
	sourceXml: string
}) {
	const { project, target, sourceXml } = params
	const imported = await project.importFile(
		new File([sourceXml], 'BCU_Template.isd', { type: 'text/xml' }),
	)
	const sourceQuery = project.openDocument(imported.documentId).query
	const ref = await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' })
	const anchor = await projectRoot(target.query)
	const targetInstance = await iedNamed({ query: target.query, name: 'BCU1' })
	return { verb: 'ied', sourceQuery, ref, anchor, scenario: 'template', targetInstance } as const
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

/** The root of the project. */
async function projectRoot(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const root = await query.getRoot()
	return { tagName: 'SCL', id: root.id }
}
