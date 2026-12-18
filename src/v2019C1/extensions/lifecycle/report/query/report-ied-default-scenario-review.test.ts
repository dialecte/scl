import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply/apply'
import projectEmpty from '@/v2019C1/extensions/lifecycle/apply/fixtures/project-p-empty.xml?raw'
import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import icdP1Version1 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import icdP1Version2 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import isdTemplate from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/isd-template-of-a-bay-controller.xml?raw'
import {
	iedsOf,
	lifecycleOf,
	place,
} from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'
import { createSclTestProject } from '@/v2019C1/test/hydrated-test'

import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleApplyParams } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { Opened } from '@/v2019C1/extensions/lifecycle/report/query/__tests__/report-ied-default-scenario-test-steps.types'
import type * as Core from '@dialecte/core'

// What the round-1 review of the default asked: a report of a new IED is not stale for an IED renamed, deleted, or
// placed from another file since; `update.ied` refuses a report made for another operation; an ICD onto an open ISD
// follows `scenarioOf`; the apply looks the IEDs placed from the source up once; and the target is read before the
// base is checked.
describe('tx.lifecycle.apply - a report of an ICD made with no scenario, what is not stale', () => {
	it('the IED placed from the source renamed between the report and its apply -> applied, a second IED placed', async () => {
		const { opened, lifecycle, report } = await reportedOncePlaced()
		const [placed] = await iedsOf({ opened })
		if (!placed) throw new Error('the placed IED expected')
		await opened.source.document.transaction(async function rename(tx) {
			await tx.update(placed, { attributes: { name: 'RENAMED' } })
		})

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report } })

		expect(refusal).toBeUndefined()
		const ieds = await iedsOf({ opened })
		expect(ieds).toHaveLength(2)
		const lineages = await lineagesOf({ opened, ieds })
		const sourceUuid = await sourceUuidOf({ lifecycle })
		expect(lineages).toEqual([sourceUuid, sourceUuid])
	})

	it('the IED placed from the source deleted between the report and its apply -> applied, one IED placed', async () => {
		const { opened, lifecycle, report } = await reportedOncePlaced()
		const [placed] = await iedsOf({ opened })
		if (!placed) throw new Error('the placed IED expected')
		await opened.source.document.transaction(async function remove(tx) {
			await tx.delete(placed)
		})

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report } })

		expect(refusal).toBeUndefined()
		const ieds = await iedsOf({ opened })
		expect(ieds.map((ied) => ied.id)).not.toContain(placed.id)
		expect(ieds).toHaveLength(1)
	})

	it('an IED placed from another file between the report and its apply -> applied, two IEDs', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })
		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		// another version: other bytes, so other uuids, so its IED is not placed from this source
		await place({ opened, xml: icdP1Version2, scenario: 'instantiate' })

		const refusal = await applyOf({ opened, lifecycle: { ...lifecycle, report } })

		expect(refusal).toBeUndefined()
		const ieds = await iedsOf({ opened })
		expect(ieds).toHaveLength(2)
		const lineages = await lineagesOf({ opened, ieds })
		const sourceUuid = await sourceUuidOf({ lifecycle })
		expect(lineages.filter((lineage) => lineage === sourceUuid)).toHaveLength(1)
	})

	it('a defaulted report applied -> the IEDs placed from the source looked up once', async () => {
		const { opened, lifecycle, report } = await reportedOncePlaced()

		const iedLooks = await opened.source.document.transaction(async function countLooks(tx) {
			const counted = countDocumentQueryReads(tx)
			await apply(counted.query, { ...lifecycle, report })
			return counted
				.calls()
				.filter((call) => call.method === 'getRecordsByTagName' && call.args[0] === 'IED').length
		})

		expect(iedLooks).toBe(1)
	})
})

describe('tx.lifecycle.update.ied and query.lifecycle.report - the operation a report was made for', () => {
	it('a report of an ICD made with no scenario passed to update.ied -> refused REPORT_TARGET_MISMATCH on the scenario, the document unchanged', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version2,
			fileName: 'P1.icd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })
		const report = await opened.source.document.query.lifecycle.report(lifecycle)
		const before = await exportedOf({ opened })

		const refusal = await opened.source.document
			.transaction(async function updateFromReport(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef: lifecycle.ref,
					anchor: lifecycle.anchor,
					fileType: 'ICD',
					report,
					decisions: new Map(),
				})
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'REPORT_TARGET_MISMATCH',
			meta: { field: 'scenario' },
		})
		const after = await exportedOf({ opened })
		expect(after).toBe(before)
	})

	it('an ICD reported onto an open ISD with no scenario and no targetInstance -> the operation scenarioOf answers, instantiate', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const { documentId } = await opened.project.importFile(
			new File([isdTemplate], 'BCU_Template.isd', { type: 'text/xml' }),
		)
		const isd = await opened.project.openDocument(documentId)
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(isd.query)
		const answer = await isd.query.lifecycle.scenarioOf.ied({ sourceQuery, ref })

		const report = await isd.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor })

		expect(answer).toEqual(expect.objectContaining({ scenario: 'instantiate' }))
		expect(report.target?.scenario).toBe('instantiate')
	})

	it('a source of an extension no IED is read from, given a base and instantiate -> refused for the extension before the base', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const sourceQuery = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.fsd',
		})
		const lifecycle = await lifecycleOf({ opened, sourceQuery })

		const refusal = await opened.source.document.query.lifecycle
			// @ts-expect-error instantiate takes no base: the refusal under test
			.report({ ...lifecycle, scenario: 'instantiate', baseQuery: sourceQuery })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'sourceExtension', value: '.fsd', reason: 'source-extension' },
		})
	})
})

/** An ICD placed once as a new IED, the same bytes imported again and reported with no scenario. */
async function reportedOncePlaced() {
	const opened = await createSclTestProject({ sourceXml: projectEmpty })
	await place({ opened, xml: icdP1Version1, scenario: 'instantiate' })
	const sourceQuery = await importSource({
		project: opened.project,
		xml: icdP1Version1,
		fileName: 'P1.icd',
	})
	const lifecycle = await lifecycleOf({ opened, sourceQuery })
	const report = await opened.source.document.query.lifecycle.report(lifecycle)
	return { opened, lifecycle, report }
}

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

/** The project as a file, record ids included. */
async function exportedOf(params: { opened: Opened }): Promise<string> {
	const { file } = await params.opened.project.export({
		documentId: params.opened.source.documentId,
		indent: false,
		withDatabaseIds: true,
	})
	return file.text()
}

/** The source IED's uuid: the lineage an IED placed from it carries. */
async function sourceUuidOf(params: {
	lifecycle: { sourceQuery: Core.Query<Config>; ref: Scl.Ref<'IED'> }
}): Promise<string | undefined> {
	const { uuid } = await params.lifecycle.sourceQuery.getAttributes(params.lifecycle.ref)
	return uuid
}

/** The `templateUuid` each IED of the project carries, in the order given. */
async function lineagesOf(params: {
	opened: Opened
	ieds: readonly { id: string }[]
}): Promise<(string | undefined)[]> {
	const query = params.opened.source.document.query
	const lineages: (string | undefined)[] = []
	for (const ied of params.ieds) {
		const { templateUuid } = await query.getAttributes({ tagName: 'IED', id: ied.id })
		lineages.push(templateUuid)
	}
	return lineages
}
