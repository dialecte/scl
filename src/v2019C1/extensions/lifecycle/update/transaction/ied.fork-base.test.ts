import openIsdXml from '../../integration/ied/fixtures/isd-bcu1-version-1.xml?raw'
import otherVersionXml from '../../integration/ied/fixtures/isd-bcu1-version-2.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type Project = SclTest.ActParams<SclTest.BaseXmlTestCase>['project']

/** What an IED update given its base writes of an IED's lineage, history and values. */
async function lineageOf(query: Core.Query<Config>): Promise<Lineage> {
	const references = await query.getRecordsByTagName('SclFileReference')
	const ieds = await query.getRecordsByTagName('IED')
	const values = await query.getRecordsByTagName('Val')
	return {
		references: references.length,
		templateUuids: ieds.map((ied) => attributeOf({ ied, name: 'templateUuid' })),
		uuids: ieds.map((ied) => attributeOf({ ied, name: 'uuid' })),
		values: values.map((value) => value.value),
	}
}

/** The value of an attribute of an IED, empty when it has none. */
function attributeOf(params: {
	ied: { attributes: readonly { name: string; value?: unknown }[] }
	name: string
}): string {
	return String(params.ied.attributes.find((a) => a.name === params.name)?.value ?? '')
}

type Lineage = {
	references: number
	templateUuids: string[]
	uuids: string[]
	values: string[]
}

// A fork given its previous revision is no template update: the three-way, the re-stamp and the revision of a base
// given to an IED template update do not apply, however its groups are decided.
describe('tx.lifecycle.apply - an IED fork given its previous revision, every group skipped', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the open ISD forked onto its other version, given the version it was placed from → no reference listed, no uuid written':
			{ sourceXml: otherVersionXml, targetXml: openIsdXml },
	}

	async function act(params: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const { project } = params
		const open = await importIsd({ project, xml: openIsdXml, fileName: 'BCU1.isd' })
		const other = await importIsd({ project, xml: otherVersionXml, fileName: 'BCU1-r2.isd' })
		const base = await importIsd({ project, xml: openIsdXml, fileName: 'BCU1-r1.isd' })
		const ref = await iedNamed({ query: other.query, name: 'BCU1' })
		const lifecycle = {
			verb: 'ied',
			scenario: 'fork',
			sourceQuery: other.query,
			baseQuery: base.query,
			ref,
			anchor: await rootOf(open.query),
		} as const
		const before = await lineageOf(open.query)
		const report = await open.query.lifecycle.report(lifecycle)
		const declined = new Map(
			report.instances
				.flatMap((instance) => instance.groups)
				.map((group) => [group.id, 'skip'] as const),
		)
		await open.transaction(async function applyDeclined(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: declined } })
		})
		const after = await lineageOf(open.query)
		// the version 2 changes something, every group of it skipped: it all stays as the open ISD held it
		expect(declined.size).toBeGreaterThan(0)
		expect(after).toEqual(before)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** Import an ISD of the case into the project and open it. */
async function importIsd(params: { project: Project; xml: string; fileName: string }) {
	const { project, xml, fileName } = params
	const { documentId } = await project.importFile(new File([xml], fileName, { type: 'text/xml' }))
	return project.openDocument(documentId)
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

/** The root of a document. */
async function rootOf(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const root = await query.getRoot()
	return { tagName: 'SCL', id: root.id }
}
