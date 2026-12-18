import isdTemplateRenamingCtrl from '../../extensions/lifecycle/integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renaming-ctrl-to-ctl.xml?raw'
import projectNorthWithSub1 from '../../extensions/lifecycle/integration/ied/fixtures/project-north-with-bcu1-and-sub1-subscribing-to-it.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// BCU1 is updated from a revision of its template that renames its device CTRL to CTL, and the update is accepted:
// SUB1's input names CTL, a change of the addresses SUB1 reads that the project's file must be asked for.
describe('tx.lifecycle.apply - an update of an IED renaming what another IED names, accepted', () => {
	const testCases: SclTest.TestCases = {
		'the revision renaming the device CTRL to CTL, accepted: SUB1 follows and lists the project file, BCU1 does not':
			{
				sourceXml: isdTemplateRenamingCtrl,
				targetXml: projectNorthWithSub1,
				expectedQueries: [
					'//default:IED[@name="SUB1"]//default:ExtRef[@uuid="c0000000-0000-4000-8000-000000000007"][@ldInst="CTL"]',
					'//default:IED[@name="SUB1"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="f0000000-0000-4000-8000-000000000020"]',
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
		const decisions = new Map(
			groups.map(
				(group) => [group.id, group.requiresDecision ? 'accept' : group.suggestedAction] as const,
			),
		)
		await target.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The update of BCU1 from a revision of its template ISD, as the lifecycle takes it. */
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
		anchor: await rootOf(target.query),
		scenario: 'template',
		targetInstance: await iedNamed({ query: target.query, name: 'BCU1' }),
	} as const
}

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

async function rootOf(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const root = await query.getRoot()
	return { tagName: 'SCL', id: root.id }
}
