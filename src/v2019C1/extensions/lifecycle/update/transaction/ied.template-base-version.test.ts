import icdNoVersion from './fixtures/icd-p1-2007c5-stating-no-version-naming-its-file.xml?raw'
import icdVersion1 from './fixtures/icd-p1-2007c5-version-1-naming-its-file.xml?raw'
import icdVersion1RevisionB from './fixtures/icd-p1-2007c5-version-1-revision-b-naming-its-file.xml?raw'
import icdVersion1NoRevision from './fixtures/icd-p1-2007c5-version-1-stating-no-revision-naming-its-file.xml?raw'
import icdC5Version2 from './fixtures/icd-p1-2007c5-version-2-naming-its-file.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2KeepingUuids from './fixtures/icd-p1-version-2-keeping-the-uuids-of-version-1.xml?raw'
import projectWestMintedUuid from './fixtures/project-west-with-bay1-p1-placed-from-a-file-given-a-minted-uuid.xml?raw'
import projectWestNamingItself from './fixtures/project-west-with-bay1-p1-placed-from-a-file-naming-itself.xml?raw'
import projectWestRecordingNoVersion from './fixtures/project-west-with-bay1-p1-recording-no-version.xml?raw'
import projectWestVersions1Then2 from './fixtures/project-west-with-bay1-p1-recording-version-1-then-version-2.xml?raw'
import projectWestWithoutRevision from './fixtures/project-west-with-bay1-p1-recording-version-1-without-revision.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import { templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const FILE_UUID = 'f0000000-0000-4000-8000-000000000201'
const MINTED_UUID = 'f0000000-0000-4000-8000-0000000002ff'
const BASE_FILE_NAME = 'P1-version-1.icd'

/** The values of a file reference as the refusal names them. */
function icdReference(params: {
	version: string
	revision: string
	fileName: string
	fileUuid?: string
}): Record<string, string> {
	return { fileType: 'ICD', fileUuid: '', ...params }
}

type RefusalOutcome = { key?: string; meta?: unknown }

/** What a refused call ended in; empty when it was made. */
function refusalOutcomeOf(error: unknown): RefusalOutcome {
	const refusal = toDialecteError(error)
	return { key: refusal?.key, meta: refusal?.meta }
}

type RefusedReportCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	expectedMeta: Record<string, unknown>
}

// The base given to an IED update must be the version the IED last records: another version is refused, the report
// ends there, whatever else the files hold.
describe('query.lifecycle.report - an IED update given a base that is not the version the IED records', () => {
	const testCases: SclTest.TestCases<RefusedReportCase> = {
		'BAY1_P1 records 1 A, version 2 given as the base → refused REVISION_BASE_OTHER_FILE, template-base-version, recorded 1 A, base 2 A':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2,
				targetXml: projectWest,
				baseXml: icdVersion2KeepingUuids,
				expectedMeta: {
					reason: 'template-base-version',
					recorded: icdReference({ version: '1', revision: 'A', fileName: 'P1.icd' }),
					base: icdReference({ version: '2', revision: 'A', fileName: BASE_FILE_NAME }),
				},
			},
		'BAY1_P1 records 1 A then 2 A, version 1 given as the base → refused template-base-version, recorded the second reference':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2,
				targetXml: projectWestVersions1Then2,
				baseXml: baseP1,
				expectedMeta: {
					reason: 'template-base-version',
					recorded: icdReference({ version: '2', revision: 'A', fileName: 'P1.icd' }),
					base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
				},
			},
		'same file uuid, base 1 B against the recorded 1 A → refused template-base-version': {
			// the source names its own file by the uuid the recorded reference holds (2007C5)
			sourceXml: icdC5Version2,
			targetXml: projectWestNamingItself,
			baseXml: icdVersion1RevisionB,
			expectedMeta: {
				reason: 'template-base-version',
				recorded: icdReference({
					version: '1',
					revision: 'A',
					fileName: 'P1.icd',
					fileUuid: FILE_UUID,
				}),
				base: icdReference({
					version: '1',
					revision: 'B',
					fileName: BASE_FILE_NAME,
					fileUuid: FILE_UUID,
				}),
			},
		},
		'same file uuid, a base without revision (the original) against the recorded 1 A → refused template-base-version':
			{
				// the source names its own file by the uuid the recorded reference holds (2007C5)
				sourceXml: icdC5Version2,
				targetXml: projectWestNamingItself,
				baseXml: icdVersion1NoRevision,
				expectedMeta: {
					reason: 'template-base-version',
					recorded: icdReference({
						version: '1',
						revision: 'A',
						fileName: 'P1.icd',
						fileUuid: FILE_UUID,
					}),
					base: icdReference({
						version: '1',
						revision: '',
						fileName: BASE_FILE_NAME,
						fileUuid: FILE_UUID,
					}),
				},
			},
		'BAY1_P1 records 1 with no revision (the original), base 1 A → refused template-base-version': {
			// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
			sourceXml: icdVersion2,
			targetXml: projectWestWithoutRevision,
			baseXml: baseP1,
			expectedMeta: {
				reason: 'template-base-version',
				recorded: icdReference({ version: '1', revision: '', fileName: 'P1.icd' }),
				base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
			},
		},
	}

	async function act(params: SclTest.ActParams<RefusedReportCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const outcome = await target.query.lifecycle
			.report(lifecycle)
			.then(() => ({}), refusalOutcomeOf)
		expect(outcome).toEqual({ key: 'REVISION_BASE_OTHER_FILE', meta: testCase.expectedMeta })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type DirectUpdateCase = SclTest.BaseXmlTestCase & { baseXml: string; expectedReason: string }

// The recipe reads the base as the report does: the same refusal, nothing staged.
describe('tx.lifecycle.update.ied - an IED update, no report, given a base that is not the version the IED records', () => {
	const testCases: SclTest.TestCases<DirectUpdateCase> = {
		'BAY1_P1 records 1 A, version 2 given as the base → refused REVISION_BASE_OTHER_FILE, template-base-version, nothing staged':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2,
				targetXml: projectWest,
				baseXml: icdVersion2KeepingUuids,
				expectedReason: 'template-base-version',
				// the document stays as it was: PTRC1 is not dropped, PTOC1 is not gained
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
	}

	async function act(params: SclTest.ActParams<DirectUpdateCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance, baseQuery } = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		let outcome: RefusalOutcome = {}
		let staged: readonly unknown[] = []
		await target.transaction(async function updateTheIed(tx) {
			outcome = await tx.lifecycle.update
				.ied({ sourceQuery, iedRef: ref, anchor, fileType: 'ICD', targetInstance, baseQuery })
				.then(() => ({}), refusalOutcomeOf)
			staged = tx.getStagedOperations()
		})
		expect(outcome.key).toBe('REVISION_BASE_OTHER_FILE')
		expect((outcome.meta as { reason?: string } | undefined)?.reason).toBe(testCase.expectedReason)
		expect(staged).toEqual([])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type RefusedFileOrVersionCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	expectedMeta: Record<string, unknown>
}

// A base is also refused when it names another file than the IED records, and when a version cannot be confirmed.
describe('query.lifecycle.report - an IED update given a base of another file, or whose version cannot be confirmed', () => {
	const testCases: SclTest.TestCases<RefusedFileOrVersionCase> = {
		'BAY1_P1 records 1 A, a base stating no version → refused template-base-version-missing, missing version':
			{
				// the source names its own file by the uuid the recorded reference holds (2007C5)
				sourceXml: icdC5Version2,
				targetXml: projectWestNamingItself,
				baseXml: icdNoVersion,
				expectedMeta: {
					reason: 'template-base-version-missing',
					missing: ['version'],
					recorded: icdReference({
						version: '1',
						revision: 'A',
						fileName: 'P1.icd',
						fileUuid: FILE_UUID,
					}),
					base: icdReference({
						version: '',
						revision: '',
						fileName: BASE_FILE_NAME,
						fileUuid: FILE_UUID,
					}),
				},
			},
		'BAY1_P1 records the file uuid X, a base naming U at the same version → refused template-base-file, no missing':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestMintedUuid,
				baseXml: icdVersion1,
				expectedMeta: {
					reason: 'template-base-file',
					recorded: icdReference({
						version: '1',
						revision: 'A',
						fileName: 'P1.icd',
						fileUuid: MINTED_UUID,
					}),
					base: icdReference({
						version: '1',
						revision: 'A',
						fileName: BASE_FILE_NAME,
						fileUuid: FILE_UUID,
					}),
				},
			},
		'BAY1_P1 records a reference with an empty version, base 1 A → refused template-base-recorded-version-missing, missing version':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2,
				targetXml: projectWestRecordingNoVersion,
				baseXml: baseP1,
				expectedMeta: {
					reason: 'template-base-recorded-version-missing',
					missing: ['version'],
					recorded: icdReference({ version: '', revision: '', fileName: 'P1.icd' }),
					base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
				},
			},
		'BAY1_P1 records an empty version and the base states none → refused template-base-recorded-version-missing, before the base’s own reason':
			{
				// the source names its own file by the uuid the base holds (2007C5)
				sourceXml: icdC5Version2,
				targetXml: projectWestRecordingNoVersion,
				baseXml: icdNoVersion,
				expectedMeta: {
					reason: 'template-base-recorded-version-missing',
					missing: ['version'],
					recorded: icdReference({ version: '', revision: '', fileName: 'P1.icd' }),
					base: icdReference({
						version: '',
						revision: '',
						fileName: BASE_FILE_NAME,
						fileUuid: FILE_UUID,
					}),
				},
			},
		'BAY1_P1 records the file uuid X 1 A, a base naming U at 2 A → refused template-base-file, the uuid decides before the version':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2,
				targetXml: projectWestMintedUuid,
				baseXml: icdC5Version2,
				expectedMeta: {
					reason: 'template-base-file',
					recorded: icdReference({
						version: '1',
						revision: 'A',
						fileName: 'P1.icd',
						fileUuid: MINTED_UUID,
					}),
					base: icdReference({
						version: '2',
						revision: 'A',
						fileName: BASE_FILE_NAME,
						fileUuid: FILE_UUID,
					}),
				},
			},
	}

	async function act(params: SclTest.ActParams<RefusedFileOrVersionCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const outcome = await target.query.lifecycle
			.report(lifecycle)
			.then(() => ({}), refusalOutcomeOf)
		expect(outcome).toEqual({ key: 'REVISION_BASE_OTHER_FILE', meta: testCase.expectedMeta })
		// `missing` is named by the two missing reasons only: the key is absent for the others
		const hasMissing = Object.hasOwn((outcome as { meta: object }).meta, 'missing')
		expect(hasMissing).toBe('missing' in testCase.expectedMeta)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The recipe reads the base as the report does: the same refusal for another file, nothing staged.
describe('tx.lifecycle.update.ied - an IED update, no report, given a base of another file', () => {
	const testCases: SclTest.TestCases<DirectUpdateCase> = {
		'BAY1_P1 records the file uuid X, a base naming U at the same version → refused REVISION_BASE_OTHER_FILE, template-base-file, nothing staged':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestMintedUuid,
				baseXml: icdVersion1,
				expectedReason: 'template-base-file',
				// the document stays as it was: the PTRC1 of version 1 is still there
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<DirectUpdateCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance, baseQuery } = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		let outcome: RefusalOutcome = {}
		let staged: readonly unknown[] = []
		await target.transaction(async function updateTheIed(tx) {
			outcome = await tx.lifecycle.update
				.ied({ sourceQuery, iedRef: ref, anchor, fileType: 'ICD', targetInstance, baseQuery })
				.then(() => ({}), refusalOutcomeOf)
			staged = tx.getStagedOperations()
		})
		expect(outcome.key).toBe('REVISION_BASE_OTHER_FILE')
		expect((outcome.meta as { reason?: string } | undefined)?.reason).toBe(testCase.expectedReason)
		expect(staged).toEqual([])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
