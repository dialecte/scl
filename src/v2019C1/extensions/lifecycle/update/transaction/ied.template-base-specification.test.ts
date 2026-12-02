import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import isdTemplateFirst from '../../integration/ied/fixtures/isd-template-of-a-bay-controller.xml?raw'
import projectNorthOwnLNode from './fixtures/project-north-with-an-own-lnode-of-line-protection-bound-to-no-ied.xml?raw'
import { groupLines } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedNamedParams, OpenIsdParams } from './ied.template-base-specification.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// The specification beside the IED is not paired with the base: the lineage tells what it loses, as for an update given
// no base. An LNode the project made in it, carrying no lineage, is the project's own and stays.
describe('tx.lifecycle.apply - an S-IED update given the first revision of its template as its base', () => {
	const testCases: SclTest.TestCases = {
		'the revision of the template, LineProtection also holding an LNode of the project s own, the first revision as its base → that LNode stays':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthOwnLNode,
				expectedQueries: [
					'//default:Function[@name="LineProtection"]/default:LNode[@uuid="b0000000-0000-4000-8000-000000000017"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await openIsd({
			project,
			xml: testCase.sourceXml,
			fileName: 'BCU_Template.isd',
		})
		const baseQuery = await openIsd({
			project,
			xml: isdTemplateFirst,
			fileName: 'BCU_Template_1.isd',
		})
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			baseQuery,
			ref: await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' }),
			anchor: await projectRoot(target.query),
			scenario: 'template',
			targetInstance: await iedNamed({ query: target.query, name: 'BCU1' }),
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		// the revision drops one LNode of its own lineage; the project's own is listed as the project's, never as removed
		const lines = groupLines(report).filter((line) => line.tagName === 'LNode')
		expect(lines.filter((line) => line.change === 'removed')).toHaveLength(1)
		expect(lines.filter((line) => line.change === 'target-only')).toHaveLength(1)
		const groups = report.instances.flatMap((instance) => instance.groups)
		const decisions = new Map(groups.map((group) => [group.id, group.suggestedAction] as const))
		await target.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Import an ISD of the case into the project and open it. */
async function openIsd(params: OpenIsdParams): Promise<Core.Query<Config>> {
	const { project, xml, fileName } = params
	const imported = await project.importFile(new File([xml], fileName, { type: 'text/xml' }))
	return project.openDocument(imported.documentId).query
}

/** The IED of a document named so. */
async function iedNamed(params: IedNamedParams): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.name },
	})
	if (!ied) throw new Error(`no IED ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}

/** The root of a document. */
async function projectRoot(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const [root] = await query.getRecordsByTagName('SCL')
	if (!root) throw new Error('no SCL root')
	return { tagName: 'SCL', id: root.id }
}
