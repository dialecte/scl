import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import { reportOrFail } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }

/** The empty document the IID of P1 is written into. */
const emptyIid = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} ${CUSTOM_RECORD_ID_ATTRIBUTE}="empty-iid"/>`

type RoundTripCase = SclTest.BaseXmlTestCase & { expected: unknown }

/** What an IID of P1 read back, reported on P1 under every-change and applied with no decision, tells. */
type RoundTrip = {
	correlation: string | undefined
	groups: number
	needsDecisions: boolean
	warnings: unknown[]
	documentUnchanged: boolean
	p1UuidsUnchanged: boolean
}

// The IID of P1 exported from North and read back unchanged updates P1 with nothing: the acceptance of an update from an
// IID. North is the source document, the IID is written into the target.
describe('an IID of P1 exported from North and read back unchanged, reported and applied on P1', () => {
	const testCases: SclTest.TestCases<RoundTripCase> = {
		'the IID of P1 read back, reported on P1 under every-change → no group, needsDecisions false, no warning; apply writes nothing':
			{
				sourceXml: projectNorth,
				targetXml: emptyIid,
				expected: {
					correlation: 'lineage',
					groups: 0,
					needsDecisions: false,
					warnings: [],
					documentUnchanged: true,
					p1UuidsUnchanged: true,
				},
			},
	}

	async function act(params: SclTest.ActParams<RoundTripCase>): Promise<void> {
		const told = await roundTrip({ ...params, readBack: asExported })
		expect(told).toEqual(params.testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The same IID read back without any uuid: its import derives them from the file's content, P1 found by its name.
describe('an IID of P1 exported from North and read back without uuids, reported and applied on P1', () => {
	const testCases: SclTest.TestCases<RoundTripCase> = {
		'the same exported file with every uuid stripped, imported with its content hash → no group, and after apply every uuid of P1 unchanged, the data set entries, connections and inputs still naming the uuids the project held':
			{
				sourceXml: projectNorth,
				targetXml: emptyIid,
				expected: {
					correlation: 'name',
					groups: 0,
					p1UuidsUnchanged: true,
					// the uuids naming P1's elements, as North holds them
					references: [
						'ConnectedAP apUuid d5000000-0000-4000-8000-000000000002',
						'ConnectedAP apUuid e5100000-0000-4000-8000-000000000002',
						'ExtRef srcCBUuid d5000000-0000-4000-8000-000000000006',
						'FCDA lnUuid d5000000-0000-4000-8000-000000000004',
						'FCDA lnUuid d5000000-0000-4000-8000-000000000007',
					],
				},
			},
	}

	async function act(params: SclTest.ActParams<RoundTripCase>): Promise<void> {
		const { correlation, groups, p1UuidsUnchanged } = await roundTrip({
			...params,
			readBack: withoutUuids,
		})
		const references = await referenceUuids({ source: params.source })
		expect({ correlation, groups, p1UuidsUnchanged, references }).toEqual(params.testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** P1 extracted into the IID, read back as `readBack` gives it, reported on P1 under every-change and applied. */
async function roundTrip(
	params: SclTest.ActParams<RoundTripCase> & { readBack: (xml: string) => string },
): Promise<RoundTrip> {
	const { project, source, target, readBack } = params
	if (!target) throw new Error('target required')
	await target.transaction(async function exportTheIid(tx) {
		await tx.lifecycle.extract.ied({
			fileType: 'IID',
			sourceQuery: source.query,
			iedRef: P1,
			tool: 'TEST',
			who: 'test',
		})
	})
	const exported = await project.export({ documentId: target.documentId, indent: false })
	const text = await exported.file.text()
	const sourceQuery = await importSource({ project, xml: readBack(text), fileName: 'P1.iid' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(source.query)
	const lifecycle = {
		verb: 'ied',
		scenario: 'fork',
		sourceQuery,
		ref,
		anchor,
		targetInstance: P1,
	} satisfies Parameters<typeof source.query.lifecycle.report>[0]
	const report = await reportOrFail(
		source.query.lifecycle.report({ ...lifecycle, decisionPolicy: 'every-change' }),
	)
	const before = await project.export({ documentId: source.documentId, indent: false })
	const uuidsBefore = await uuidsOfP1({ source })
	await source
		.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the apply was refused: ${String(error)}`)
		})
	const after = await project.export({ documentId: source.documentId, indent: false })
	const uuidsAfter = await uuidsOfP1({ source })
	const textBefore = await before.file.text()
	const textAfter = await after.file.text()
	return {
		correlation: report.instances[0]?.correlation,
		groups: allGroups(report).length,
		needsDecisions: report.needsDecisions,
		warnings: report.warnings ?? [],
		documentUnchanged: textAfter === textBefore,
		p1UuidsUnchanged: uuidsAfter.join() === uuidsBefore.join() && uuidsBefore.length === 7,
	}
}

/** The IID as it was exported. */
function asExported(xml: string): string {
	return xml
}

/** P1's uuid and those of every element it holds, sorted. */
async function uuidsOfP1(params: {
	source: SclTest.ActParams<RoundTripCase>['source']
}): Promise<string[]> {
	const { query } = params.source
	const { uuid } = await query.getAttributes(P1)
	const below = await query.findDescendants(P1)
	const uuids = Object.values(below)
		.flat()
		.flatMap(function uuidOf(record) {
			const held = readAttribute({ record, name: 'uuid', defaults: 'none' })
			return held ? [held] : []
		})
	return [...(uuid ? [uuid] : []), ...uuids].sort()
}

/** The IID as a file without uuids would give it: every element uuid and every uuid naming an element left out. */
function withoutUuids(xml: string): string {
	return xml.replaceAll(/ (uuid|lnUuid|apUuid|srcCBUuid)="[^"]*"/g, '')
}

/** The uuids the project's data set entries, connections and inputs name elements by, sorted. */
async function referenceUuids(params: {
	source: SclTest.ActParams<RoundTripCase>['source']
}): Promise<string[]> {
	const { query } = params.source
	const entries = await query.getRecordsByTagName('FCDA')
	const connections = await query.getRecordsByTagName('ConnectedAP')
	const inputs = await query.getRecordsByTagName('ExtRef')
	return [
		...entries.map(
			(record) => `FCDA lnUuid ${readAttribute({ record, name: 'lnUuid', defaults: 'none' })}`,
		),
		...connections.map(
			(record) =>
				`ConnectedAP apUuid ${readAttribute({ record, name: 'apUuid', defaults: 'none' })}`,
		),
		...inputs.flatMap(function srcCBUuidOf(record) {
			const held = readAttribute({ record, name: 'srcCBUuid', defaults: 'none' })
			return held ? [`ExtRef srcCBUuid ${held}`] : []
		}),
	].sort()
}
