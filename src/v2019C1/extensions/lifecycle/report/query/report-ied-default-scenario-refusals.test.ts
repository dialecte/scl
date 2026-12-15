import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import vendorIcdOnW1 from '@/v2019C1/extensions/lifecycle/apply/fixtures/icd-p1-of-the-2007-b-4-edition-on-w1-with-its-own-subnetwork-settings.xml?raw'
import projectOnW1WithSettings from '@/v2019C1/extensions/lifecycle/apply/fixtures/project-on-w1-with-its-own-bit-rate-and-text.xml?raw'
import projectEmpty from '@/v2019C1/extensions/lifecycle/apply/fixtures/project-p-empty.xml?raw'
import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import icdP1Version1 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import icdP1Version2 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import {
	iedsOf,
	lifecycleOf,
	place,
	treeOf,
} from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps'
import { createSclTestProject } from '@/v2019C1/test/hydrated-test'

import type { Config } from '@/v2019C1/config'
import type {
	LifecycleApplyParams,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { Opened } from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps.types'
import type * as Core from '@dialecte/core'

// What the default asks of a report: applied twice it is stale, a base needs the update named, a report made for the
// update before the change is one made for another target, and the file written is the one `template` writes.
describe('tx.lifecycle.apply - a report of an ICD made with no scenario', () => {
	it('that report applied a second time -> refused REPORT_STALE, the IED it placed named, nothing written', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const again = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery: again })
		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		await applyOf({ opened, lifecycle: { ...lifecycle, report } })
		const placedOnce = await iedsOf({ opened })
		const second = placedOnce[1]
		if (!second) throw new Error('the second IED expected')
		const treesBefore = await Promise.all(placedOnce.map((ied) => treeOf({ opened, ied })))

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report } })

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'REPORT_STALE',
			meta: { kind: 'placed', element: { tagName: 'IED', id: second.id } },
		})
		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => ied.id)).toEqual(placedOnce.map((ied) => ied.id))
		const treesAfter = await Promise.all(ieds.map((ied) => treeOf({ opened, ied })))
		expect(treesAfter).toEqual(treesBefore)
	})

	it('a baseQuery with no scenario and no targetInstance -> refused REVISION_BASE_WITHOUT_FORK, by the report and by the apply', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const baseQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version2,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })

		const reported = await opened.source.document.query.lifecycle
			.report({ ...lifecycle, baseQuery })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		const applied = await applyOf({ opened, lifecycle: { ...lifecycle, baseQuery, report } })

		const expected = {
			key: 'REVISION_BASE_WITHOUT_FORK',
			meta: { scenario: 'instantiate', verb: 'ied' },
		}
		expect(reported && { key: reported.key, meta: reported.meta }).toEqual(expected)
		expect(applied && { key: applied.key, meta: applied.meta }).toEqual(expected)
		const ieds = await iedsOf({ opened })
		expect(ieds).toEqual([])
	})

	it('a report made with the template scenario, applied with none -> refused REPORT_TARGET_MISMATCH on the scenario, nothing written', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })
		// the scenario a report made before the change recorded for an ICD
		const report = await opened.source.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report } })

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'REPORT_TARGET_MISMATCH',
			meta: { field: 'scenario' },
		})
		const ieds = await iedsOf({ opened })
		expect(ieds).toEqual([])
	})

	it('the vendor ICD placed into the W1 project with no scenario -> the same file as with the template scenario, the uuids the placement mints aside', async () => {
		const withNone = await placedOnW1({ scenario: undefined })
		const withTemplate = await placedOnW1({ scenario: 'template' })

		expect(withNone.minted).toBeGreaterThan(0)
		expect(withNone.file).toBe(withTemplate.file)
	})
})

// A report of a new IED names the IEDs already placed from its source: one placed since, by another report or by the
// same one, makes it stale; a report made to update a named IED is one made for another target than the default.
describe('tx.lifecycle.apply - a report of an ICD kept from going stale', () => {
	it('a defaulted report applied with an explicit instantiate after another placement -> refused REPORT_STALE, that IED named, nothing written', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })
		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		// the same bytes imported again carry the same uuids: its IED is placed from the same source
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const placedSince = await iedsOf({ opened })
		const [since] = placedSince
		if (!since) throw new Error('the IED placed since expected')
		const treeBefore = await treeOf({ opened, ied: since })

		const refusal = await applyOf({
			opened,
			lifecycle: { ...lifecycle, scenario: 'instantiate', report },
		})

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'REPORT_STALE',
			meta: { kind: 'placed', element: { tagName: 'IED', id: since.id } },
		})
		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => ied.id)).toEqual([since.id])
		const treeAfter = await treeOf({ opened, ied: since })
		expect(treeAfter).toEqual(treeBefore)
	})

	it('a report made with a targetInstance, applied without it -> refused REPORT_TARGET_MISMATCH on the scenario, nothing written', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const [placed] = await iedsOf({ opened })
		if (!placed) throw new Error('the placed IED expected')
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version2,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })
		const report = await opened.source.document.query.lifecycle.report({
			...lifecycle,
			targetInstance: placed,
		})
		const treeBefore = await treeOf({ opened, ied: placed })

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report } })

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'REPORT_TARGET_MISMATCH',
			meta: { field: 'scenario' },
		})
		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => ied.id)).toEqual([placed.id])
		const treeAfter = await treeOf({ opened, ied: placed })
		expect(treeAfter).toEqual(treeBefore)
	})

	it('two reports made before either is applied, applied one after the other -> the second refused REPORT_STALE, the first IED named, nothing more written', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })
		const first = await opened.source.document.query.lifecycle.report(lifecycle)
		const second = await opened.source.document.query.lifecycle.report(lifecycle)
		await applyOf({ opened, lifecycle: { ...lifecycle, report: first } })
		const [placed] = await iedsOf({ opened })
		if (!placed) throw new Error('the IED the first report placed expected')
		const treeBefore = await treeOf({ opened, ied: placed })

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report: second } })

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'REPORT_STALE',
			meta: { kind: 'placed', element: { tagName: 'IED', id: placed.id } },
		})
		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => ied.id)).toEqual([placed.id])
		const treeAfter = await treeOf({ opened, ied: placed })
		expect(treeAfter).toEqual(treeBefore)
	})
})

/** Apply a report in its own transaction: the refusal it threw, `undefined` when it wrote. */
async function applyOf(params: { opened: Opened; lifecycle: LifecycleApplyParams }) {
	const { opened, lifecycle } = params
	return opened.source.document
		.transaction(async function applyReport(tx) {
			await tx.lifecycle.apply(lifecycle)
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
}

/**
 * The vendor ICD placed on the W1 project with report and apply under the scenario given, the project exported: each uuid
 * the placement minted (in neither the project's file nor the source document) written by its first occurrence, so two
 * placements compare; every other value as written, `templateUuid` included.
 */
async function placedOnW1(params: { scenario: LifecycleScenario | undefined }) {
	const opened = await createSclTestProject({ sourceXml: projectOnW1WithSettings })
	const sourceQuery = await importSource({
		project: opened.project,
		xml: vendorIcdOnW1,
		fileName: 'P1.icd',
	})
	const lifecycle = {
		...(await lifecycleOf({ opened, sourceQuery })),
		...(params.scenario ? { scenario: params.scenario } : {}),
	}
	const report = await opened.source.document.query.lifecycle.report(lifecycle)
	await opened.source.document.transaction(async function placeIcd(tx) {
		await tx.lifecycle.apply({ ...lifecycle, report })
	})
	const sourceUuids = await uuidsHeldBy({ query: sourceQuery })
	const { file } = await opened.project.export({
		documentId: opened.source.documentId,
		indent: true,
		withDatabaseIds: false,
	})
	const text = await file.text()
	const minted = new Map<string, string>()
	for (const [, uuid] of text.matchAll(/ uuid="([^"]+)"/g)) {
		if (
			!uuid ||
			minted.has(uuid) ||
			sourceUuids.has(uuid) ||
			projectOnW1WithSettings.includes(uuid)
		)
			continue
		minted.set(uuid, `minted-${minted.size + 1}`)
	}
	let normalised = text
	for (const [uuid, name] of minted) normalised = normalised.replaceAll(uuid, name)
	return { file: normalised, minted: minted.size }
}

/** Every uuid the records of a document hold. */
async function uuidsHeldBy(params: { query: Core.Query<Config> }): Promise<Set<string>> {
	const held = new Set<string>()
	const root = await params.query.getRoot()
	const tree = await params.query.getTree({ tagName: 'SCL', id: root.id })
	function collect(node: { attributes: unknown; tree: unknown[] }) {
		const attributes = node.attributes as { name: string; value: string }[]
		const uuid = attributes.find((attribute) => attribute.name === 'uuid')?.value
		if (uuid) held.add(uuid)
		for (const child of node.tree) collect(child as typeof node)
	}
	if (tree) collect(tree as never)
	return held
}
