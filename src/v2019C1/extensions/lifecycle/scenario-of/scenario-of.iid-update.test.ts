import iidGainingPtoc2 from '../update/transaction/fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidOfAnotherUuid from '../update/transaction/fixtures/iid-update/iid-p1-of-another-uuid.xml?raw'
import iidOfNoDevice from '../update/transaction/fixtures/iid-update/iid-p1-of-no-device.xml?raw'
import iidOtherManufacturer from '../update/transaction/fixtures/iid-update/iid-p1-without-uuids-other-manufacturer.xml?raw'
import iidP2WithoutUuids from '../update/transaction/fixtures/iid-update/iid-p2-without-uuids.xml?raw'
import iidP2 from '../update/transaction/fixtures/iid-update/iid-p2.xml?raw'
import iidP9CarryingP1sUuid from '../update/transaction/fixtures/iid-update/iid-p9-carrying-p1s-uuid.xml?raw'
import isdOfAnotherFile from '../update/transaction/fixtures/iid-update/isd-of-another-file.xml?raw'
import projectFixed from '../update/transaction/fixtures/iid-update/project-north-with-p1-fixed.xml?raw'
import projectOfNoDevice from '../update/transaction/fixtures/iid-update/project-north-with-p1-of-no-device.xml?raw'
import projectNorth from '../update/transaction/fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** What the query answers, or what a verb tells: its error's key and meta, or what it ran. */
type Told = { key: string; meta: unknown } | Record<string, unknown>

type UpdateCase = SclTest.BaseXmlTestCase & {
	/** The IED of the project the consumer names, by its record id. */
	updates: string
	/** The open document, when it is no project: its file, imported under its name. */
	open?: { xml: string; fileName: string }
	expected: { answered: Told; reported: Told; updated: Told }
}

const P1_UUID = 'd5000000-0000-4000-8000-000000000001'
const P2_UUID = 'd5100000-0000-4000-8000-000000000001'

/** The query, the report and update.ied refusing alike: the thrown meta is the query's plus the reason it adds. */
function refusedAlike(refusal: {
	key: string
	meta: Record<string, unknown>
	reason?: string
}): UpdateCase['expected'] {
	const { reason, ...answered } = refusal
	const thrown = reason ? { ...answered, meta: { ...answered.meta, reason } } : answered
	return { answered, reported: thrown, updated: thrown }
}

/** The query answering a fork found so, the report listing the update of P1 found so, update.ied running. */
function updatesP1(correlation: string): UpdateCase['expected'] {
	return {
		answered: { scenario: 'fork', sameFile: false, correlation },
		reported: { correlation, updates: 'p1' },
		updated: { ran: true },
	}
}

function notAVersion(meta: Record<string, string>): UpdateCase['expected'] {
	return refusedAlike({ key: 'NOT_A_VERSION_OF_FILE', meta })
}

function notAnInstance(named: string): UpdateCase['expected'] {
	return refusedAlike({
		key: 'TARGET_INSTANCE_REQUIRED',
		meta: { instances: [], named: { tagName: 'IED', id: named } },
		reason: 'not-an-instance',
	})
}

// The consumer names the IED of the project an IID updates: verified to be it, by its uuid, else by its name and device.
// The query, the report and update.ied (the apply's recipe) read one decision.
describe('query.lifecycle.scenarioOf.ied - the IED of a project an IID updates, the report and update.ied alike', () => {
	const testCases: SclTest.TestCases<UpdateCase> = {
		'P1 s IID with targetInstance P1, both carrying one uuid → fork, correlation lineage, sameFile false, P1 updated':
			{
				// the IID's IED carries P1's uuid (d5000000-...-0001)
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				updates: 'p1',
				expected: updatesP1('lineage'),
			},
		'an IID without uuids, its IED named P1 of P1 s manufacturer and type, targetInstance P1 → fork, correlation name, P1 s root pinned':
			{
				// every uuid of the IID stripped: its import derives them from its content
				sourceXml: withoutUuids(iidGainingPtoc2),
				targetXml: projectNorth,
				updates: 'p1',
				expected: updatesP1('name'),
			},
		'P1 s IID carrying another IED uuid, the name P1 and P1 s manufacturer and type → fork, correlation name':
			{
				// the IID's IED carries a5000000-...-0010, its elements P1's uuids
				sourceXml: iidOfAnotherUuid,
				targetXml: projectNorth,
				updates: 'p1',
				expected: updatesP1('name'),
			},
		'an IID of P2 carrying the uuid the project gives P2, targetInstance P1 → refused NOT_A_VERSION_OF_FILE other-ied, both uuids':
			{
				sourceXml: iidP2,
				targetXml: projectNorth,
				updates: 'p1',
				expected: notAVersion({ reason: 'other-ied', iedUuid: P1_UUID, otherIedUuid: P2_UUID }),
			},
		'an IID without uuids, its IED named P2, targetInstance P1 → refused NOT_A_VERSION_OF_FILE other-name, both names':
			{
				sourceXml: iidP2WithoutUuids,
				targetXml: projectNorth,
				updates: 'p1',
				expected: notAVersion({ reason: 'other-name', iedName: 'P1', otherIedName: 'P2' }),
			},
		'an IID without uuids, its IED named P1 made by OTHER, targetInstance P1 → refused NOT_A_VERSION_OF_FILE other-device, both devices':
			{
				sourceXml: iidOtherManufacturer,
				targetXml: projectNorth,
				updates: 'p1',
				expected: notAVersion({
					reason: 'other-device',
					manufacturer: 'ACME',
					type: 'P1',
					otherManufacturer: 'OTHER',
					otherType: 'P1',
				}),
			},
		'an IID without uuids, its IED and P1 both named P1 and neither naming a manufacturer or a type → refused NOT_A_VERSION_OF_FILE other-device, the device not verifiable':
			{
				sourceXml: iidOfNoDevice,
				targetXml: projectOfNoDevice,
				updates: 'p1',
				expected: notAVersion({ reason: 'other-device' }),
			},
		'targetInstance naming a logical node → refused TARGET_INSTANCE_REQUIRED not-an-instance, the element named':
			{
				// p1-ptoc1 is P1's PTOC1
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				updates: 'p1-ptoc1',
				expected: notAnInstance('p1-ptoc1'),
			},
		'targetInstance naming an IED the project lacks → refused TARGET_INSTANCE_REQUIRED not-an-instance, the element named':
			{
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				updates: 'an-ied-the-project-lacks',
				expected: notAnInstance('an-ied-the-project-lacks'),
			},
		'targetInstance P1 holding the fix engineering right → refused OPTION_NOT_AVAILABLE ied-frozen, as for any update':
			{
				sourceXml: iidGainingPtoc2,
				targetXml: projectFixed,
				updates: 'p1',
				expected: refusedAlike({
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'engRight', value: 'fix' },
					reason: 'ied-frozen',
				}),
			},
		'P1 s IID with targetInstance P1 on an open ISD of another file → refused NOT_A_VERSION_OF_FILE other-file, as any fork there':
			{
				// the ISD's Header names b5000000-...-0001, the IID's a5000000-...-0001
				sourceXml: iidGainingPtoc2,
				open: { xml: isdOfAnotherFile, fileName: 'P1.isd' },
				updates: 'P1',
				expected: notAVersion({
					reason: 'other-file',
					fileUuid: 'b5000000-0000-4000-8000-000000000001',
					otherFileUuid: 'a5000000-0000-4000-8000-000000000001',
				}),
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<UpdateCase>): Promise<void> {
		const open = await openDocumentOf({ project, target, testCase })
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
		const ref = await onlyIed({ sourceQuery })
		const targetInstance = await iedOf({ query: open.query, updates: testCase.updates })
		const anchor = await projectRoot(open.query)
		const answer = await open.query.lifecycle.scenarioOf.ied({ sourceQuery, ref, targetInstance })
		const reported = await told(
			open.query.lifecycle
				.report({ verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor, targetInstance })
				.then((report) => {
					const [instance] = report.instances
					return { correlation: instance?.correlation, updates: instance?.rootRef?.id }
				}),
		)
		const updated = await told(
			open
				.prepare(async function updateTheIed(tx) {
					await tx.lifecycle.update.ied({
						sourceQuery,
						iedRef: ref,
						anchor,
						fileType: 'IID',
						scenario: 'fork',
						targetInstance,
					})
				})
				.then(() => ({ ran: true })),
		)
		const answered =
			'refused' in answer ? { key: answer.refused.code, meta: answer.refused.meta } : answer
		expect({ answered, reported, updated }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An IID never renames the IED: one carrying the IED's uuid under another name is refused, and nothing is written.
describe('query.lifecycle.scenarioOf.ied - an IID carrying P1 s uuid under another IED name', () => {
	type RenamingCase = SclTest.BaseXmlTestCase & {
		expected: { answered: Told; reported: Told; updated: Told }
	}

	const testCases: SclTest.TestCases<RenamingCase> = {
		'P1 s IID carrying P1 s uuid under the IED name P9, targetInstance P1 → refused NOT_A_VERSION_OF_FILE other-name, both names in meta, nothing written':
			{
				sourceXml: iidP9CarryingP1sUuid,
				targetXml: projectNorth,
				expected: notAVersion({ reason: 'other-name', iedName: 'P1', otherIedName: 'P9' }),
				expectedQueries: [
					'/default:SCL[count(default:IED)=3]/default:IED[@name="P1"][@uuid="d5000000-0000-4000-8000-000000000001"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="P9"]',
					'//default:LN[@lnClass="PTOC"][@inst="2"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<RenamingCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
		const ref = await onlyIed({ sourceQuery })
		const targetInstance = await iedOf({ query: target.query, updates: 'p1' })
		const anchor = await projectRoot(target.query)
		const answer = await target.query.lifecycle.scenarioOf.ied({ sourceQuery, ref, targetInstance })
		const reported = await told(
			target.query.lifecycle
				.report({ verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor, targetInstance })
				.then(() => ({ reported: true })),
		)
		const updated = await told(
			target
				.transaction(async function updateTheIed(tx) {
					await tx.lifecycle.update.ied({
						sourceQuery,
						iedRef: ref,
						anchor,
						fileType: 'IID',
						scenario: 'fork',
						targetInstance,
					})
				})
				.then(() => ({ ran: true })),
		)
		const answered =
			'refused' in answer ? { key: answer.refused.code, meta: answer.refused.meta } : answer
		expect({ answered, reported, updated }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** What a call tells: what it gives, or the key and meta of its error. */
async function told(call: Promise<Record<string, unknown>>): Promise<Told> {
	return call.catch((error: unknown) => {
		const refusal = toDialecteError(error)
		if (!refusal) throw error
		return { key: refusal.key, meta: refusal.meta }
	})
}

/** The IID as a file without uuids would give it: every element uuid and every uuid naming an element left out. */
function withoutUuids(xml: string): string {
	return xml.replaceAll(/ (uuid|lnUuid|apUuid|srcCBUuid)="[^"]*"/g, '')
}

/** The document the update runs on: the case's open file imported under its name, else the project. */
async function openDocumentOf(params: {
	project: SclTest.ActParams<UpdateCase>['project']
	target: SclTest.ActParams<UpdateCase>['target']
	testCase: UpdateCase
}) {
	const { project, target, testCase } = params
	if (!testCase.open) {
		if (!target) throw new Error('target required')
		return target
	}
	const opened = await project.importFile(
		new File([testCase.open.xml], testCase.open.fileName, { type: 'text/xml' }),
	)
	return project.openDocument(opened.documentId)
}

/** The element the consumer names: by its record id, else the IED of that name. */
async function iedOf(params: {
	query: Core.Query<Config>
	updates: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.updates },
	})
	return { tagName: 'IED', id: ied?.id ?? params.updates }
}
