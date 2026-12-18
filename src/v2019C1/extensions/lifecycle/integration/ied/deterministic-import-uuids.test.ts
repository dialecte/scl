import icdP1Version1 from './fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import iidWithoutUuids from './fixtures/iid-p1-with-a-substation-of-one-lnode-without-uuids.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import projectEmpty from '@/v2019C1/extensions/lifecycle/apply/fixtures/project-p-empty.xml?raw'
import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test/hydrated-test'

import type { Config } from '@/v2019C1/config'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type * as Core from '@dialecte/core'

type Opened = Awaited<ReturnType<typeof createSclTestProject>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The same bytes imported twice hold the same uuids: what that changes for an IED placed from them. */
describe('placements from two imports of the same bytes', () => {
	it('v1 imported twice, instantiated from each -> the same uuids in both documents, two IEDs of one lineage', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const first = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const second = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})

		await place({ opened, sourceQuery: first, scenario: 'instantiate', fileType: 'ICD' })
		await place({ opened, sourceQuery: second, scenario: 'instantiate', fileType: 'ICD' })

		const firstUuids = await uuidsOf({ query: first })
		const secondUuids = await uuidsOf({ query: second })
		expect(secondUuids).toEqual(firstUuids)
		const lineages = (await opened.source.document.query.getRecordsByTagName('IED')).map((ied) =>
			readAttribute({ record: ied, name: 'templateUuid' }),
		)
		const sourceIedUuid = firstUuids.find(([tagName]) => tagName === 'IED')?.[1]
		expect(sourceIedUuid).toMatch(UUID)
		expect(lineages).toEqual([sourceIedUuid, sourceIedUuid])
	})

	it('a template placement from a re-import of bytes already placed -> refused OPTION_NOT_AVAILABLE already-in-project', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const first = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})
		const placed = await place({
			opened,
			sourceQuery: first,
			scenario: 'template',
			fileType: 'ICD',
		})
		expect(placed).toBeUndefined()
		const again = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1.icd',
		})

		const refusal = await place({
			opened,
			sourceQuery: again,
			scenario: 'template',
			fileType: 'ICD',
		})

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'scenario', value: 'template', reason: 'already-in-project' },
		})
	})

	// lineage through v2 needs its base (a later lot): a third import of v1 stands for the template both came from
	it('IEDs instantiated from two imports of v1, a template report from a third -> both instances found', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		for (const fileName of ['P1-a.icd', 'P1-b.icd']) {
			const sourceQuery = await importSource({
				project: opened.project,
				xml: icdP1Version1,
				fileName,
			})
			await place({ opened, sourceQuery, scenario: 'instantiate', fileType: 'ICD' })
		}
		const third = await importSource({
			project: opened.project,
			xml: icdP1Version1,
			fileName: 'P1-c.icd',
		})

		const ref = await onlyIed({ sourceQuery: third })
		const anchor = await projectRoot(opened.source.document.query)
		const refusal = await opened.source.document.query.lifecycle
			.report({
				verb: 'ied',
				sourceQuery: third,
				ref,
				anchor,
				scenario: 'template',
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)

		expect(refusal?.key).toBe('TARGET_INSTANCE_REQUIRED')
		expect((refusal?.meta as { instances?: unknown[] } | undefined)?.instances).toHaveLength(2)
	})

	it('an IID without uuids imported twice, forked from each under another name -> the second fork refused already-in-project', async () => {
		const opened = await createSclTestProject({ sourceXml: projectEmpty })
		const first = await importSource({
			project: opened.project,
			xml: iidWithoutUuids,
			fileName: 'P1.iid',
		})
		const placed = await place({ opened, sourceQuery: first, scenario: 'fork', fileType: 'IID' })
		expect(placed).toBeUndefined()
		const again = await importSource({
			project: opened.project,
			xml: iidWithoutUuids,
			fileName: 'P1.iid',
		})

		const refusal = await place({
			opened,
			sourceQuery: again,
			scenario: 'fork',
			fileType: 'IID',
			name: 'P1_AGAIN',
		})
		// the reason the thrown meta adds to the check's, as the engine answers it for the same source
		const answer = await scenarioAnswerOf({ opened, sourceQuery: again })

		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'scenario', value: 'fork', reason: 'already-in-project' },
		})
		expect(answer).toEqual({
			refused: expect.objectContaining({
				code: 'OPTION_NOT_AVAILABLE',
				reason: 'already-in-project',
				meta: { option: 'scenario', value: 'fork' },
			}),
		})
	})
})

/** Place a source's only IED into the project with `instantiate.ied`: its refusal, `undefined` when placed. */
async function place(params: {
	opened: Opened
	sourceQuery: Core.Query<Config>
	scenario: LifecycleScenario
	fileType: 'ICD' | 'IID'
	name?: string
}) {
	const { opened, sourceQuery, scenario, fileType, name } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(opened.source.document.query)
	const overrides = name ? new Map([[iedRef.id, { name }]]) : undefined
	return opened.source.document
		.transaction(async function placeIed(tx) {
			await tx.lifecycle.instantiate.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType,
				scenario,
				overrides,
			})
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
}

/** Each record's tag and uuid in a source document, the tags of v1 that carry one, in the order the store gives them. */
async function uuidsOf(params: { query: Core.Query<Config> }): Promise<[string, string][]> {
	const held: [string, string][] = []
	for (const tagName of ['Header', 'SubNetwork', 'IED', 'AccessPoint', 'LDevice', 'LN0'] as const) {
		for (const record of await params.query.getRecordsByTagName(tagName)) {
			held.push([record.tagName, readAttribute({ record, name: 'uuid' }) ?? ''])
		}
	}
	return held
}

/** What `query.lifecycle.scenarioOf.ied` answers for a source's only IED placed into the project. */
async function scenarioAnswerOf(params: { opened: Opened; sourceQuery: Core.Query<Config> }) {
	const { opened, sourceQuery } = params
	const ref = await onlyIed({ sourceQuery })
	return opened.source.document.query.lifecycle.scenarioOf.ied({ sourceQuery, ref })
}
