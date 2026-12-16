import {
	iidUpdateOf,
	reportAndApply,
} from './__tests__/ied.iid-update-source-file.pinned.test-helpers'
import {
	applyTemplateUpdate,
	expectRecordedWithReads,
	groupTagsOf,
	headerAndMinimumFilesOf,
	ownerAndRightOf,
	headerUuidOf,
	referencesOf,
	templateCopiesTold,
} from './__tests__/ied.iid-update-source-file.test-helpers'
import iidListingNoSourceFile from './fixtures/iid-update/iid-p1-gaining-ptoc2-listing-no-source-file.xml?raw'
import iidWithoutUuids from './fixtures/iid-update/iid-p1-gaining-ptoc2-without-uuids.xml?raw'
import iidGainingPtoc2 from './fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidOwnerSouthDataflow from './fixtures/iid-update/iid-p1-owner-south-dataflow-gaining-ptoc2.xml?raw'
import iidRevisionB from './fixtures/iid-update/iid-p1-revision-b-gaining-ptoc2.xml?raw'
import iidChangingNothing from './fixtures/iid-update/iid-p1-without-owner.xml?raw'
import projectRecordingRevisionA from './fixtures/iid-update/project-north-recording-iid-revision-a.xml?raw'
import projectRecordingRevisionBThenA from './fixtures/iid-update/project-north-recording-iid-revision-b-then-a.xml?raw'
import projectOwnedBySouth from './fixtures/iid-update/project-north-with-p1-owned-by-south.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import projectWithSpecificationP1 from './fixtures/iid-update/project-north-with-specification-p1.xml?raw'
import templateOfP1 from './fixtures/iid-update/ssd-bay-template-of-p1-gaining-pdis-1.xml?raw'
import { everyGroup } from './ied-vendor-private-test-steps'
import {
	ICD_REFERENCE,
	IID_FILE_UUID,
	IID_REFERENCE_ELEMENT,
	MINTED_HEADER_UUID,
	P1_IED,
	P1_OF_THE_PROJECT,
	P1_PDIS1,
	P1_PTOC2,
	iidReference,
} from './ied.iid-update-source-file.test.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type {
	ReadsCase,
	RecordedCase,
	SpecificationCase,
} from './ied.iid-update-source-file.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// An IID without uuids is found by its name; the reference names the file by the uuid its import minted.
describe('tx.lifecycle.apply - P1 s IID without uuids, every group accepted', () => {
	const testCases: SclTest.TestCases<RecordedCase> = {
		'P1 s IID without any uuid, imported with its content hash, gaining PTOC2 → P1 keeping its uuid, the IID recorded last with the uuid its import minted for its Header and its file name':
			{
				// every uuid of the IID removed, its Header included: its import derives them from the content
				sourceXml: iidWithoutUuids,
				targetXml: projectNorth,
				expectedReferences: [ICD_REFERENCE, iidReference(MINTED_HEADER_UUID, 'A')],
				expectedQueries: [P1_OF_THE_PROJECT, P1_PTOC2],
			},
	}

	async function act(params: SclTest.ActParams<RecordedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const minted = await headerUuidOf({ query: update.sourceQuery })
		await reportAndApply({
			target,
			update,
			decide: (report) => everyGroup({ report, decision: 'accept' }),
		})
		expect(minted).toBeDefined()
		const references = await referencesOf({ query: target.query })
		expect(references).toEqual(
			testCase.expectedReferences.map((line) => line.replace(MINTED_HEADER_UUID, minted ?? '')),
		)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The history is ordered, the latest import last; a version already listed is moved, not repeated.
describe('tx.lifecycle.apply - the IID s next revision on a project already recording the IID', () => {
	const testCases: SclTest.TestCases<RecordedCase> = {
		'the IID s revision B gaining PTOC2 on a project recording its revision A → the references in order the ICD, revision A, revision B':
			{
				// P1 lists the ICD, then the IID of revision A
				sourceXml: iidRevisionB,
				targetXml: projectRecordingRevisionA,
				expectedReferences: [
					ICD_REFERENCE,
					iidReference(IID_FILE_UUID, 'A'),
					iidReference(IID_FILE_UUID, 'B'),
				],
				expectedQueries: [P1_PTOC2],
			},
		'the IID s revision B gaining PTOC2 on a project recording its revision B then its revision A → the references in order the ICD, revision A, revision B, revision B listed once':
			{
				// P1 lists the ICD, the IID of revision B, then the IID of revision A
				sourceXml: iidRevisionB,
				targetXml: projectRecordingRevisionBThenA,
				expectedReferences: [
					ICD_REFERENCE,
					iidReference(IID_FILE_UUID, 'A'),
					iidReference(IID_FILE_UUID, 'B'),
				],
				expectedQueries: [P1_PTOC2],
			},
	}

	async function act(params: SclTest.ActParams<RecordedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		await reportAndApply({
			target,
			update,
			decide: (report) => everyGroup({ report, decision: 'accept' }),
		})
		const references = await referencesOf({ query: target.query })
		expect(references).toEqual(testCase.expectedReferences)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The file is recorded; the owner and the right the IID names are never taken, the report lists nothing on the file.
describe('tx.lifecycle.apply - P1 s IID naming the owner South and the right dataflow, every group accepted', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the IID of owner South and right dataflow gaining PTOC2 on a North-owned P1 → the IID recorded, owner and right as before, no group on the references, the minimum files and the Header unchanged':
			{
				// P1 holds no owner in the project
				sourceXml: iidOwnerSouthDataflow,
				targetXml: projectNorth,
				expectedQueries: [P1_PTOC2],
			},
		'the IID of owner South and right dataflow gaining PTOC2 on a South-owned P1 → the IID recorded, owner and right as before, no group on the references, the minimum files and the Header unchanged':
			{
				// P1 is owned by South in the project
				sourceXml: iidOwnerSouthDataflow,
				targetXml: projectOwnedBySouth,
				expectedQueries: [P1_PTOC2],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const before = await headerAndMinimumFilesOf({ query: target.query })
		const ownerAndRightBefore = await ownerAndRightOf({
			query: target.query,
			ied: update.targetInstance,
		})
		const report = await reportAndApply({
			target,
			update,
			decide: (reported) => everyGroup({ report: reported, decision: 'accept' }),
		})
		const ownerAndRightAfter = await ownerAndRightOf({
			query: target.query,
			ied: update.targetInstance,
		})
		const after = await headerAndMinimumFilesOf({ query: target.query })
		const references = await referencesOf({ query: target.query })
		expect({
			ownerAndRightUnchanged: ownerAndRightAfter === ownerAndRightBefore,
			groupsOnReferences: groupTagsOf(report).filter(isAboutReferences),
			lastReference: references.at(-1),
			headerAndMinimumFilesUnchanged: after.join() === before.join(),
		}).toEqual({
			ownerAndRightUnchanged: true,
			groupsOnReferences: [],
			lastReference: iidReference(IID_FILE_UUID, 'A'),
			headerAndMinimumFilesUnchanged: true,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The apply of the report records the IID; the record reads the IID four times (the calls of the record by name).
describe('the reads of the IID by the apply of an update that records it', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		'the report of P1 s IID gaining PTOC2, every group accepted, applied → the IID recorded, the IID read as many times as without the record and four calls more, each named':
			{
				// the IID of P1 gaining PTOC2, its IED listing the ICD P1.icd as North's does
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				expectedRecordCalls: {
					'getRecordsByTagName:Header': 2,
					'getAttributes:Header': 1,
					getRoot: 1,
					getDocumentInfo: 3,
				},
				expectedTotal: 94,
			},
	}

	async function act(params: SclTest.ActParams<ReadsCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const report = await target.query.lifecycle.report({
			...update,
			decisionPolicy: 'every-change',
		})
		const counted = countDocumentQueryReads(update.sourceQuery)
		const decisions = everyGroup({ report, decision: 'accept' })
		await target.transaction(async function applyCounted(tx) {
			await tx.lifecycle.apply({
				...update,
				sourceQuery: counted.query,
				report,
				resolution: { decisions },
			})
		})
		await expectRecordedWithReads({ target, counted, testCase })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The verb on its own records the same reference, the IID read the same four more times.
describe('the reads of the IID by update.ied when it records it', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		'update.ied of P1 s IID gaining PTOC2 → the IID recorded, the IID read as many times as without the record and four calls more, each named':
			{
				// the IID of P1 gaining PTOC2, its IED listing the ICD P1.icd as North's does
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				expectedRecordCalls: {
					'getRecordsByTagName:Header': 2,
					'getAttributes:Header': 1,
					getRoot: 1,
					getDocumentInfo: 1,
				},
				expectedTotal: 107,
			},
	}

	async function act(params: SclTest.ActParams<ReadsCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const counted = countDocumentQueryReads(update.sourceQuery)
		await target.transaction(async function updateCounted(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery: counted.query,
				iedRef: update.ref,
				anchor: update.anchor,
				fileType: 'IID',
				scenario: 'fork',
				targetInstance: update.targetInstance,
			})
		})
		await expectRecordedWithReads({ target, counted, testCase })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A specification IED updated from an IID is a real device: recorded, classified as one, left by the template update.
describe('tx.lifecycle.apply - P1 s IID applied to a specification P1, every group accepted', () => {
	const testCases: SclTest.TestCases<SpecificationCase> = {
		'P1 s IID gaining PTOC2 on a specification P1 → the IID recorded, P1 read as implemented, and the update of its bay template leaving P1 s copy and writing nothing to it':
			{
				// P1 is the copy of the bay template's IED (its lineage) and lists no ICD nor IID; the IID lists none either
				sourceXml: iidListingNoSourceFile,
				targetXml: projectWithSpecificationP1,
				templateXml: templateOfP1,
				expectedQueries: [
					P1_PTOC2,
					`${P1_IED}/default:IEDSourceFiles/default:SclFileReference[@fileType="IID"]`,
				],
				unexpectedQueries: [P1_PDIS1],
			},
	}

	async function act(params: SclTest.ActParams<SpecificationCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		await reportAndApply({
			target,
			update,
			decide: (report) => everyGroup({ report, decision: 'accept' }),
		})
		const classified = (await target.query.lifecycle.classifyIeds()).filter(
			(entry) => entry.name === 'P1',
		)
		const { lifecycle, told } = await templateCopiesTold({
			project,
			target,
			templateXml: testCase.templateXml,
		})
		const references = await referencesOf({ query: target.query })
		await applyTemplateUpdate({ target, update: lifecycle })
		expect({
			classified: classified.map((entry) => `${entry.kind} ${entry.basis}`),
			told,
			references,
		}).toEqual({
			classified: ['implemented provenance'],
			told: { warnings: [{ code: 'ied-changes-not-applied', reason: 'real-ied' }] },
			references: [iidReference(IID_FILE_UUID, 'A')],
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Whether a group is about the files an IED lists. */
function isAboutReferences(tag: string): boolean {
	return tag === 'IEDSourceFiles' || tag === 'SclFileReference'
}

// An IID that changes nothing, given to the verb with no report to hold it back: the file is recorded, nothing else written.
describe('tx.lifecycle.update.ied - P1 s IID that changes nothing, given no report', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'update.ied of an IID that changes nothing, given no report → the IID recorded, nothing else written':
			{
				// the IID of P1 exactly as North holds it
				sourceXml: iidChangingNothing,
				targetXml: projectNorth,
			},
	}

	async function act(params: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOf({ project, query: target.query, xml: testCase.sourceXml })
		const exportedBefore = await project.export({ documentId: target.documentId, indent: false })
		await target.transaction(async function updateWithoutReport(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery: update.sourceQuery,
				iedRef: update.ref,
				anchor: update.anchor,
				fileType: 'IID',
				scenario: 'fork',
				targetInstance: update.targetInstance,
			})
		})
		const exportedAfter = await project.export({ documentId: target.documentId, indent: false })
		const textBefore = await exportedBefore.file.text()
		const textAfter = await exportedAfter.file.text()
		const references = await referencesOf({ query: target.query })
		expect({
			references,
			otherwiseUnchanged: textAfter.replace(IID_REFERENCE_ELEMENT, '') === textBefore,
		}).toEqual({
			references: [ICD_REFERENCE, iidReference(IID_FILE_UUID, 'A')],
			otherwiseUnchanged: true,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})
