import icdVersion1 from './fixtures/icd-p1-2007c5-version-1-naming-its-file.xml?raw'
import icdC5Version2 from './fixtures/icd-p1-2007c5-version-2-naming-its-file.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2KeepingUuids from './fixtures/icd-p1-version-2-keeping-the-uuids-of-version-1.xml?raw'
import projectWestDeletedDs1Gcb1NoDeviceFile from './fixtures/project-west-with-bay1-p1-having-deleted-ds1-and-gcb1-recording-no-device-file.xml?raw'
import projectWestNamingItself from './fixtures/project-west-with-bay1-p1-placed-from-a-file-naming-itself.xml?raw'
import projectWestVersions1Then2 from './fixtures/project-west-with-bay1-p1-recording-version-1-then-version-2.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import {
	atSuggestedAction,
	groupLines,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DiffReport,
	TemplateBaseComparison,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclFileReferenceValues } from '@/v2019C1/extensions/reference/transaction'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const FILE_UUID = 'f0000000-0000-4000-8000-000000000201'
const BASE_FILE_NAME = 'P1-version-1.icd'

/** The values of an ICD's file reference as the report names them. */
function icdReference(params: {
	version: string
	revision: string
	fileName: string
	fileUuid?: string
}): SclFileReferenceValues {
	return { fileType: 'ICD', fileUuid: '', ...params }
}

/** What the report says of the base, one entry per instance that says anything. */
function templateBasesOf(report: DiffReport): TemplateBaseComparison[] {
	return report.instances.flatMap((instance) =>
		instance.templateBase ? [instance.templateBase] : [],
	)
}

/** The report of BAY1_P1's update, with the base the case gives (none when it gives none). */
async function reportBay1P1Update(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
	baseXml?: string
}) {
	const { project, target, sourceXml, baseXml } = params
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml,
		baseXml,
		targetInstance: BAY1_P1,
	})
	const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
	return { lifecycle, report }
}

const SET_ASIDE_BASE: TemplateBaseComparison = {
	status: 'set-aside',
	reason: 'no-device-file-reference',
	base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
}

type ComparedCase = SclTest.BaseXmlTestCase & {
	baseXml?: string
	expectedTemplateBases: TemplateBaseComparison[]
}

// The report says what the base was compared with, and the update applies as it does without that field.
describe('tx.lifecycle.apply - an IED update given the version the IED records as its base', () => {
	const testCases: SclTest.TestCases<ComparedCase> = {
		'BAY1_P1 records P1.icd 1 A, version 1 given as the base under another name → templateBase compared, naming both files, applied':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWest,
				baseXml: baseP1,
				expectedTemplateBases: [
					{
						status: 'compared',
						base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
						recorded: icdReference({ version: '1', revision: 'A', fileName: 'P1.icd' }),
					},
				],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
		'BAY1_P1 records 1 A then 2 A, version 2 given as the base → templateBase compared, recorded the second reference, applied':
			{
				// the source holds no file uuid (2007B4): the device decides the IED, the base is the update's own
				sourceXml: icdVersion2,
				targetXml: projectWestVersions1Then2,
				baseXml: icdVersion2KeepingUuids,
				expectedTemplateBases: [
					{
						status: 'compared',
						base: icdReference({ version: '2', revision: 'A', fileName: BASE_FILE_NAME }),
						recorded: icdReference({ version: '2', revision: 'A', fileName: 'P1.icd' }),
					},
				],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
		'BAY1_P1 records the file uuid U 1 A, a base of the same uuid and version under another name → templateBase compared, applied':
			{
				// the source names its own file by the uuid the recorded reference holds (2007C5)
				sourceXml: icdC5Version2,
				targetXml: projectWestNamingItself,
				baseXml: icdVersion1,
				expectedTemplateBases: [
					{
						status: 'compared',
						base: icdReference({
							version: '1',
							revision: 'A',
							fileName: BASE_FILE_NAME,
							fileUuid: FILE_UUID,
						}),
						recorded: icdReference({
							version: '1',
							revision: 'A',
							fileName: 'P1.icd',
							fileUuid: FILE_UUID,
						}),
					},
				],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
		// pin: nothing compares a base that is not given
		'BAY1_P1 records P1.icd 1 A, no base given → no templateBase, applied': {
			sourceXml: icdVersion2KeepingUuids,
			targetXml: projectWest,
			expectedTemplateBases: [],
			expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
		},
	}

	async function act(params: SclTest.ActParams<ComparedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { lifecycle, report } = await reportBay1P1Update({ project, target, ...testCase })
		expect(templateBasesOf(report)).toEqual(testCase.expectedTemplateBases)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type SetAsideCase = SclTest.BaseXmlTestCase & { baseXml: string }

// An IED recording no device file proves nothing of a base: the update runs without it, and the report says so.
describe('tx.lifecycle.apply - an IED update given a base, the IED recording no device file', () => {
	const testCases: SclTest.TestCases<SetAsideCase> = {
		'BAY1_P1 records no device file, DS1 and gcb1 deleted, version 1 given as the base → templateBase set-aside, DS1 and gcb1 listed added and written':
			{
				// the IED uuid is the lineage: version 2 holds the uuid BAY1_P1's lineage names
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestDeletedDs1Gcb1NoDeviceFile,
				baseXml: baseP1,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"]',
					'//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<SetAsideCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { lifecycle, report } = await reportBay1P1Update({ project, target, ...testCase })
		expect(templateBasesOf(report)).toEqual([SET_ASIDE_BASE])
		// no base: the deleted DS1 and gcb1 are listed added, as a project without the previous version lists them
		expect(
			groupLines(report).filter((line) => ['DataSet', 'GSEControl'].includes(line.tagName)),
		).toEqual([
			{ change: 'added', tagName: 'DataSet' },
			{ change: 'added', tagName: 'GSEControl' },
		])
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The set-aside base records nothing: with every group skipped, the update appends no reference of the base.
describe('tx.lifecycle.apply - an IED update given a base, the IED recording no device file, every group skipped', () => {
	const testCases: SclTest.TestCases<SetAsideCase> = {
		'BAY1_P1 records no device file, DS1 and gcb1 deleted, version 1 given as the base, every group skipped → no IEDSourceFiles reference appended':
			{
				// the IED uuid is the lineage: version 2 holds the uuid BAY1_P1's lineage names, and DS1 with it
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestDeletedDs1Gcb1NoDeviceFile,
				baseXml: baseP1,
				unexpectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:IEDSourceFiles',
					'//default:IED[@name="BAY1_P1"]//default:DataSet',
				],
			},
	}

	async function act(params: SclTest.ActParams<SetAsideCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { lifecycle, report } = await reportBay1P1Update({ project, target, ...testCase })
		expect(templateBasesOf(report)).toEqual([SET_ASIDE_BASE])
		const decisions = new Map(
			report.instances.flatMap((instance) => instance.groups).map(skipGroup),
		)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

function skipGroup(group: { id: string }): [string, 'skip'] {
	return [group.id, 'skip']
}
