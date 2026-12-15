import oldVersion1 from '../../integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import oldVersion2 from '../../integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import currentVersion1 from '../../integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import currentVersion2 from '../../integration/ied/fixtures/icd-p1-current-edition-version-2-gaining-lphd1-a-faster-bus-and-another-address.xml?raw'
import {
	forkOpenIcdAcceptingTheFirstGroup,
	iidUpdateOf,
	listedFilesOf,
	refusalOf,
	reportAndApply,
	uuidOf,
} from './__tests__/ied.iid-update-source-file.pinned.test-helpers'
import icdOfP1 from './fixtures/iid-update/icd-of-p1-device-iid-version.xml?raw'
import iidGainingPtoc2 from './fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidWithoutGcb1 from './fixtures/iid-update/iid-p1-without-gcb1.xml?raw'
import iidP2WithoutUuids from './fixtures/iid-update/iid-p2-without-uuids.xml?raw'
import isdOfP1 from './fixtures/iid-update/isd-of-p1-iid-file.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import { iedNamed, reportOrFail } from './ied-template-base-test-steps'
import { everyGroup } from './ied-vendor-private-test-steps'
import {
	EMPTY_IID,
	IID_IED_UUID,
	NO_IID_REFERENCE,
	NO_SOURCE_FILES,
	OPEN_ICD_FILE_NAME,
	OPEN_ISD_FILE_NAME,
	P1_FILES_AS_NORTH_HOLDS_THEM,
	P1_LISTS_THE_ICD_ONLY,
	P1_OF_THE_IID_UUID,
	P1_PTOC2,
} from './ied.iid-update-source-file.pinned.test.constants'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { importIcd } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type {
	DecidedPinCase,
	NamedOpenDocumentPinCase,
	OpenDocumentPinCase,
	RefusalPinCase,
	RoundTripPinCase,
	SourceFilePinCase,
} from './ied.iid-update-source-file.pinned.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// An IID that changes nothing writes nothing: the file is not recorded.
describe('an IID of P1 read back unchanged, applied on P1 - the pin on the files P1 lists', () => {
	// the round trip of ied.iid-round-trip.test.ts, asked here for the files P1 lists
	const testCases: SclTest.TestCases<RoundTripPinCase> = {
		'the IID of P1 exported from North and read back, reported under every-change and applied with no decision → no group, the document unchanged, P1 s IEDSourceFiles unchanged':
			{
				// North: P1 lists the ICD P1.icd only
				sourceXml: projectNorth,
				targetXml: EMPTY_IID,
				expected: {
					groups: 0,
					documentUnchanged: true,
					filesBefore: P1_FILES_AS_NORTH_HOLDS_THEM,
					filesAfter: P1_FILES_AS_NORTH_HOLDS_THEM,
				},
			},
	}

	async function act(params: SclTest.ActParams<RoundTripPinCase>): Promise<void> {
		const { project, source, target, testCase } = params
		if (!target) throw new Error('target required')
		const p1 = await iedNamed({ query: source.query, name: 'P1' })
		await target.transaction(async function exportTheIid(tx) {
			await tx.lifecycle.extract.ied({
				fileType: 'IID',
				sourceQuery: source.query,
				iedRef: p1,
				tool: 'TEST',
				who: 'test',
			})
		})
		const exported = await project.export({ documentId: target.documentId, indent: false })
		const exportedXml = await exported.file.text()
		const sourceQuery = await importSource({ project, xml: exportedXml, fileName: 'P1.iid' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(source.query)
		const update = {
			verb: 'ied',
			scenario: 'fork',
			sourceQuery,
			ref,
			anchor,
			targetInstance: p1,
		} as const
		const filesBefore = await listedFilesOf({ query: source.query })
		const exportedBefore = await project.export({ documentId: source.documentId, indent: false })
		const report = await reportOrFail(
			source.query.lifecycle.report({ ...update, decisionPolicy: 'every-change' }),
		)
		await source.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...update, report, resolution: { decisions: new Map() } })
		})
		const exportedAfter = await project.export({ documentId: source.documentId, indent: false })
		const filesAfter = await listedFilesOf({ query: source.query })
		const textBefore = await exportedBefore.file.text()
		const textAfter = await exportedAfter.file.text()
		expect({
			groups: allGroups(report).length,
			documentUnchanged: textAfter === textBefore,
			filesBefore,
			filesAfter,
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IID forked onto an open ICD or ISD is no update of a project IED: it records nothing and writes no uuid.
describe('an IID of P1 forked onto an open ICD or ISD, every group accepted - the pin on the open document s IED', () => {
	const testCases: SclTest.TestCases<NamedOpenDocumentPinCase> = {
		'P1 s IID gaining PTOC2 onto an open ICD of P1 s device holding no uuid → PTOC2 written, only the ICD reference the IID s IED carries and no IID reference, P1 keeping the uuid its import gave it and no IED carrying the IID s IED uuid':
			{
				// 2007 B 4, no file uuid: the version check reads the device; P1 holds no uuid
				sourceXml: icdOfP1,
				otherXml: iidGainingPtoc2,
				openFileName: OPEN_ICD_FILE_NAME,
				// the one reference is the ICD one the IID's IED lists itself, written with its content: the IID is not recorded
				expectedQueries: [P1_PTOC2, '/default:SCL[count(default:IED)=1]', P1_LISTS_THE_ICD_ONLY],
				unexpectedQueries: [NO_IID_REFERENCE, `//default:IED[@uuid="${IID_IED_UUID}"]`],
			},
		// a synthetic shape: an ISD and an IID sharing one Header uuid, a gate pin only
		'P1 s IID gaining PTOC2 onto an open ISD whose Header holds the IID s file uuid → PTOC2 written, no reference written beyond the ICD one, P1 keeping the IID s IED uuid':
			{
				// the ISD's P1 already lists the ICD P1.icd and holds the IID's IED uuid
				sourceXml: isdOfP1,
				otherXml: iidGainingPtoc2,
				openFileName: OPEN_ISD_FILE_NAME,
				expectedQueries: [P1_PTOC2, P1_LISTS_THE_ICD_ONLY, P1_OF_THE_IID_UUID],
				unexpectedQueries: [NO_IID_REFERENCE],
			},
	}

	async function act(
		params: SclTest.ActParams<NamedOpenDocumentPinCase>,
	): Promise<SclTest.ActResult> {
		const { project, testCase } = params
		const { sourceXml, openFileName, otherXml } = testCase
		const open = await importIcd({ project, xml: sourceXml, fileName: openFileName })
		const update = await iidUpdateOf({ project, query: open.query, xml: otherXml })
		const uuidBefore = await uuidOf({ query: open.query, ied: update.targetInstance })
		await reportAndApply({
			target: open,
			update,
			decide: (report) => everyGroup({ report, decision: 'accept' }),
		}).catch(function refused(error: unknown): never {
			return expect.fail(`the apply was refused: ${String(error)}`)
		})
		const uuidAfter = await uuidOf({ query: open.query, ied: update.targetInstance })
		expect(uuidAfter).toBe(uuidBefore)
		const xmlString = await open.query.getSnapshot({ as: 'xml' })
		return { assertOn: 'custom', xmlString }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A fork of another version of the open ICD records nothing.
describe('a fork of another version of the open ICD, one group accepted - the pin on the files the IED lists', () => {
	const testCases: SclTest.TestCases<OpenDocumentPinCase> = {
		'2007 B 4, no uuid, v2 gaining LPHD1 and a faster bus, the group adding LPHD1 accepted and the others skipped → LPHD1 written, the bus kept, no IEDSourceFiles written':
			{
				// no uuid anywhere: version 1 at 10 Mb/s, version 2 gains LPHD1 and goes to 100 Mb/s
				sourceXml: oldVersion1,
				otherXml: oldVersion2,
				expectedQueries: ['//default:LN[@lnClass="LPHD"]', '//default:BitRate[.="10"]'],
				unexpectedQueries: [NO_SOURCE_FILES, '//default:BitRate[.="100"]'],
			},
		'current edition, v2 gaining LPHD1, a faster bus and another address, the group adding LPHD1 accepted and the others skipped → LPHD1 written, the bus kept, no reference written':
			{
				// names its file and every element: version 1 at 10 Mb/s, version 2 gains LPHD1 and goes to 100 Mb/s
				sourceXml: currentVersion1,
				otherXml: currentVersion2,
				expectedQueries: ['//default:LN[@lnClass="LPHD"]', '//default:BitRate[.="10"]'],
				unexpectedQueries: ['//default:SclFileReference', '//default:BitRate[.="100"]'],
			},
	}

	async function act(params: SclTest.ActParams<OpenDocumentPinCase>): Promise<SclTest.ActResult> {
		const { project, testCase } = params
		const open = await forkOpenIcdAcceptingTheFirstGroup({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const xmlString = await open.query.getSnapshot({ as: 'xml' })
		return { assertOn: 'custom', xmlString }
	}

	runSclTestCases.withExport({ testCases, act })
})

// An IID of another IED is no version of P1: refused, nothing written.
describe('an IID of P2 without uuids applied on P1 - the pin on the refusal', () => {
	const testCases: SclTest.TestCases<RefusalPinCase> = {
		'an IID without uuids, its IED named P2, targetInstance P1 → report and apply refused NOT_A_VERSION_OF_FILE other-name, nothing written':
			{
				// the IID's IED is named P2, of P1's manufacturer and type; North lists the ICD only on P1
				sourceXml: iidP2WithoutUuids,
				targetXml: projectNorth,
				expected: {
					key: 'NOT_A_VERSION_OF_FILE',
					meta: { reason: 'other-name', iedName: 'P1', otherIedName: 'P2' },
				},
				expectedQueries: ['/default:SCL[count(default:IED)=3]', P1_LISTS_THE_ICD_ONLY],
				unexpectedQueries: [NO_IID_REFERENCE],
			},
	}

	async function act(params: SclTest.ActParams<RefusalPinCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const exportedBefore = await project.export({ documentId: target.documentId, indent: false })
		const reported = await refusalOf(target.query.lifecycle.report(update))
		const applied = await refusalOf(
			target.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery: update.sourceQuery,
					iedRef: update.ref,
					anchor: update.anchor,
					fileType: 'IID',
					scenario: 'fork',
					targetInstance: update.targetInstance,
				})
			}),
		)
		const exportedAfter = await project.export({ documentId: target.documentId, indent: false })
		const textBefore = await exportedBefore.file.text()
		const textAfter = await exportedAfter.file.text()
		expect({ reported, applied, documentUnchanged: textAfter === textBefore }).toEqual({
			reported: testCase.expected,
			applied: testCase.expected,
			documentUnchanged: true,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Every change declined writes nothing, so records nothing.
describe('an IID of P1 gaining PTOC2, every group declined - the pin on the files P1 lists', () => {
	const testCases: SclTest.TestCases<SourceFilePinCase> = {
		'P1 s IID gaining PTOC2 on North under every-change, every group skipped → no PTOC2, P1 listing the ICD only':
			{
				// the IID of P1 gaining PTOC2, its IED listing the ICD P1.icd as North's does
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				expectedQueries: [P1_LISTS_THE_ICD_ONLY, P1_OF_THE_IID_UUID],
				unexpectedQueries: [P1_PTOC2, NO_IID_REFERENCE],
			},
	}

	async function act(params: SclTest.ActParams<SourceFilePinCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const report = await reportAndApply({
			target,
			update,
			decide: (reported) => everyGroup({ report: reported, decision: 'skip' }),
		}).catch(function refused(error: unknown): never {
			return expect.fail(`the apply was refused: ${String(error)}`)
		})
		expect(allGroups(report).length).toBeGreaterThan(0)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A report holding only what the project has and the IID lacks brings no change: the file is not recorded, whatever is decided.
describe('an IID of P1 without a control block the project holds, applied from its report - the files P1 lists', () => {
	const testCases: SclTest.TestCases<DecidedPinCase> = {
		'P1 s IID without the control block GCB1 of North, its only group the target-only one, accepted → no reference written, P1 listing the ICD only':
			{
				// the IID of P1 as North holds it, without the control block GCB1: its report holds that one target-only group
				sourceXml: iidWithoutGcb1,
				targetXml: projectNorth,
				decision: 'accept',
				expectedQueries: [P1_LISTS_THE_ICD_ONLY],
				unexpectedQueries: [NO_IID_REFERENCE],
			},
		'P1 s IID without the control block GCB1 of North, its only group the target-only one, skipped → no reference written, P1 listing the ICD only':
			{
				// the same IID, the group skipped
				sourceXml: iidWithoutGcb1,
				targetXml: projectNorth,
				decision: 'skip',
				expectedQueries: [P1_LISTS_THE_ICD_ONLY],
				unexpectedQueries: [NO_IID_REFERENCE],
			},
	}

	async function act(params: SclTest.ActParams<DecidedPinCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const report = await reportAndApply({
			target,
			update,
			decide: (reported) => everyGroup({ report: reported, decision: testCase.decision }),
		}).catch(function refused(error: unknown): never {
			return expect.fail(`the apply was refused: ${String(error)}`)
		})
		const changes = allGroups(report).map((group) => group.change)
		expect(changes).toEqual(['target-only'])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
