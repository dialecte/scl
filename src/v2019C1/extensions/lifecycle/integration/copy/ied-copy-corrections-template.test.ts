import isdTemplateRevised from '../ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectNorth from '../ied/fixtures/project-north-with-bcu1-placed-from-the-template-first-revision.xml?raw'
import { applyCopy } from './copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// project-north-with-bcu1-placed-from-the-template-first-revision.xml: BCU1 placed from a template (it carries its lineage,
// a protection device with PTRC); the revised template swaps PTRC for RREC.
const BCU1 = '//default:IED[@name="BCU1"]'
const BCU1_COPY = '//default:IED[@name="BCU1_1"]'

// A copy keeps the lineage of the IED it copies: a template update started from the copy changes the copy, and leaves the
// original as it was.
describe('ied copy corrections - the update of a copy from its template', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// BCU1 copied beside itself, then updated from the revised template, starting from the copy
		'BCU1 copied, the copy updated from the revised template → RREC replaces PTRC in the copy, BCU1 unchanged':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectNorth,
				expectedQueries: [
					`${BCU1_COPY}//default:LN[@lnClass="RREC"]`,
					`${BCU1}//default:LN[@lnClass="PTRC"]`,
				],
				unexpectedQueries: [
					`${BCU1_COPY}//default:LN[@lnClass="PTRC"]`,
					`${BCU1}//default:LN[@lnClass="RREC"]`,
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const anchor = await projectRoot(target.query)
		const original = await iedNamed({ query: target.query, name: 'BCU1' })
		await expect(
			applyCopy({ document: target, copy: { verb: 'ied', ref: original, anchor } }),
		).resolves.toBe('committed')
		const imported = await project.importFile(
			new File([testCase.sourceXml], 'BCU_Template.isd', { type: 'text/xml' }),
		)
		const sourceQuery = project.openDocument(imported.documentId).query
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' }),
			anchor,
			scenario: 'template',
			targetInstance: await iedNamed({ query: target.query, name: 'BCU1_1' }),
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const decisions = new Map(
			report.instances
				.flatMap((instance) => instance.groups)
				.map((group) => [group.id, group.suggestedAction] as const),
		)
		await target.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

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

/** The root of the document. */
async function projectRoot(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const root = await query.getRoot()
	return { tagName: 'SCL', id: root.id }
}
