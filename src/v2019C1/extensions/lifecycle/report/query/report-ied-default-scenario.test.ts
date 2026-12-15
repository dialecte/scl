import { describe, expect, it } from 'vitest'

import projectEmpty from '@/v2019C1/extensions/lifecycle/apply/fixtures/project-p-empty.xml?raw'
import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import icdP1Version1 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import icdP1Version2 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import isdTemplateRevised from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectNorth from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/project-north-with-bcu1-placed-from-the-template-first-revision.xml?raw'
import {
	iedsOf,
	lifecycleOf,
	place,
	treeOf,
} from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test/hydrated-test'

import type { Scl } from '@/v2019C1/config'
import type { AppliedInstance } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { Opened } from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps.types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// An ICD placed into a project with no scenario follows `query.lifecycle.scenarioOf`: a new IED unless `targetInstance`
// names one to update. The same bytes imported twice hold the same uuids, so a second import of an ICD already placed
// is a new IED, not the update of the first. An ISD template and `update.ied` keep `template`.
describe('query.lifecycle.report and tx.lifecycle.apply - an ICD with no scenario', () => {
	it('an ICD imported twice, reported with no scenario and no targetInstance -> the target says instantiate, the IED placed from it named, a first placement offered', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		// a revision of this ICD placed first: other bytes, so another templateUuid, so its IED is not named (placedFrom
		// goes by templateUuid, not by the IED's name or type)
		await place({ opened, xml: icdP1Version2, scenario: 'instantiate' })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const [other, placed] = await iedsOf({ opened })
		if (!other || !placed) throw new Error('two IEDs expected')
		const again = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery: again })

		const report = await opened.source.document.query.lifecycle.report(lifecycle)

		const { id: document } = await opened.source.document.query.getDocumentInfo()
		const { id: source } = await again.getDocumentInfo()
		expect(report.target).toEqual({
			document,
			source,
			verb: 'ied',
			ref: lifecycle.ref,
			anchor: lifecycle.anchor,
			scenario: 'instantiate',
			fileType: 'ICD',
			collisions: 'number',
			placedFrom: [placed.id],
		})
		expect({
			templateInstances: report.templateInstances,
			roots: report.instances.map((instance) => instance.rootRef),
		}).toEqual({ templateInstances: [], roots: [undefined] })
	})

	it('that report applied -> a second IED, numbered, of the source lineage and a uuid of its own', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const again = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery: again })
		const report = await opened.source.document.query.lifecycle.report(lifecycle)

		await opened.source.document.transaction(async function applyIcd(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report })
		})

		const [sourceIed] = await again.getRecordsByTagName('IED')
		const sourceIedUuid = sourceIed && readAttribute({ record: sourceIed, name: 'uuid' })
		const ieds = (await iedsOf({ opened })).map((ied) => ({
			name: readAttribute({ record: ied, name: 'name' }),
			uuid: readAttribute({ record: ied, name: 'uuid' }),
			templateUuid: readAttribute({ record: ied, name: 'templateUuid' }),
		}))
		expect(sourceIedUuid).toMatch(UUID)
		expect(ieds.map(({ name, templateUuid }) => ({ name, templateUuid }))).toEqual([
			{ name: 'TEMPLATE', templateUuid: sourceIedUuid },
			{ name: 'TEMPLATE_1', templateUuid: sourceIedUuid },
		])
		expect(ieds[1]?.uuid).toMatch(UUID)
		expect(ieds[1]?.uuid).not.toBe(ieds[0]?.uuid)
		expect(ieds[1]?.uuid).not.toBe(sourceIedUuid)
	})

	it('a targetInstance naming TEMPLATE_1 of TEMPLATE and TEMPLATE_1 -> TEMPLATE_1 updated, TEMPLATE untouched', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const [first, second] = await iedsOf({ opened })
		if (!first || !second) throw new Error('two IEDs expected')
		const firstBefore = await treeOf({ opened, ied: first })
		const secondUuid = readAttribute({ record: second, name: 'uuid' })
		const revised = await importSource({
			project: opened.project,
			xml: icdP1Version2,
			fileName: 'P1.icd',
		})
		const lifecycle = {
			...(await lifecycleOf({ opened, sourceQuery: revised })),
			targetInstance: { tagName: 'IED', id: second.id } as const,
		}

		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		await opened.source.document.transaction(async function applyIcd(tx) {
			// an empty map accepts every group
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
		})

		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => readAttribute({ record: ied, name: 'name' }))).toEqual([
			'TEMPLATE',
			'TEMPLATE_1',
		])
		const firstAfter = await treeOf({ opened, ied: first })
		expect(firstAfter).toEqual(firstBefore)
		const updated = ieds[1]
		if (!updated) throw new Error('TEMPLATE_1 expected')
		expect(readAttribute({ record: updated, name: 'uuid' })).toBe(secondUuid)
		const updatedClasses = await lnClassesOf({ opened, ied: updated })
		const firstClasses = await lnClassesOf({ opened, ied: first })
		expect(updatedClasses).toEqual(['LLN0', 'LPHD'])
		expect(firstClasses).toEqual(['LLN0'])
	})

	it('an ISD template with no scenario, its IED placed -> its update by lineage, as before', async () => {
		const opened = await createSclTestProject({ sourceXml: projectNorth })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: isdTemplateRevised,
			fileName: 'BCU_Template.isd',
		})
		const [specification] = await sourceQuery.findByAttributes({
			tagName: 'IED',
			attributes: { name: 'SPECIFICATION' },
		})
		if (!specification) throw new Error('no IED SPECIFICATION')
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: { tagName: 'IED', id: specification.id },
			anchor: await projectRoot(opened.source.document.query),
		} as const

		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		expect(report.target?.scenario).toBe('template')
		await opened.source.document.transaction(async function applyIsd(tx) {
			// an empty map accepts every group
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
		})

		const ieds = await iedsOf({ opened })
		const bcu1 = ieds.filter((ied) => readAttribute({ record: ied, name: 'name' }) === 'BCU1')
		expect(bcu1).toHaveLength(1)
		// the revision replaces PTRC by RREC
		const protClasses = await lnClassesOf({ opened, ied: bcu1[0]!, inst: 'PROT' })
		expect(protClasses).toEqual(['LLN0', 'LPHD', 'PTOC', 'RREC'])
	})
})

describe('tx.lifecycle.update.ied - an IED placed from an ICD, no scenario', () => {
	it('the same ICD imported again, update.ied with no scenario -> the IED placed from it updated, no second IED', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const [placed] = await iedsOf({ opened })
		const again = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const iedRef = await onlyIed({ sourceQuery: again })
		const anchor = await projectRoot(opened.source.document.query)

		let applied: AppliedInstance<'IED'>[] = []
		await opened.source.document.transaction(async function updateIcd(tx) {
			applied = await tx.lifecycle.update.ied({
				sourceQuery: again,
				iedRef,
				anchor,
				fileType: 'ICD',
			})
		})

		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => readAttribute({ record: ied, name: 'name' }))).toEqual(['TEMPLATE'])
		expect(ieds[0]?.id).toBe(placed?.id)
		expect(
			applied.map((instance) => ({ id: instance.ref.id, placement: instance.placement })),
		).toEqual([{ id: placed?.id, placement: 'reconciled' }])
	})
})

/** The classes of the logical nodes of an IED, or of one of its logical devices, in document order. */
async function lnClassesOf(params: { opened: Opened; ied: Scl.Ref<'IED'>; inst?: string }) {
	const flat = await treeOf(params)
	const classes: string[] = []
	let inDevice = params.inst === undefined
	for (const { tagName, attributes } of flat) {
		function read(name: string) {
			const held = attributes as { name: string; value: string }[]
			return held.find((attribute) => attribute.name === name)?.value
		}
		if (tagName === 'LDevice') inDevice = params.inst === undefined || read('inst') === params.inst
		if (inDevice && (tagName === 'LN0' || tagName === 'LN')) classes.push(read('lnClass') ?? '')
	}
	return classes
}
