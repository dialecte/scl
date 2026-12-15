import icdVersion1 from './fixtures/icd-p1-2007c5-version-1-naming-its-file.xml?raw'
import icdC5Version1NoRevision from './fixtures/icd-p1-2007c5-version-1-stating-no-revision-naming-its-file.xml?raw'
import icdC5Version2 from './fixtures/icd-p1-2007c5-version-2-naming-its-file.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2KeepingUuids from './fixtures/icd-p1-version-2-keeping-the-uuids-of-version-1.xml?raw'
import projectWestNamingItself from './fixtures/project-west-with-bay1-p1-placed-from-a-file-naming-itself.xml?raw'
import projectWestIcdThenIid from './fixtures/project-west-with-bay1-p1-recording-the-icd-then-an-iid.xml?raw'
import projectWestVersion1WithoutRevision from './fixtures/project-west-with-bay1-p1-recording-version-1-without-revision.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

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
const PTOC_QUERY = '//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'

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

/** The report of BAY1_P1's update, with the base the case gives. */
async function reportBay1P1Update(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
	baseXml: string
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

type ComparedCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	expectedTemplateBases: TemplateBaseComparison[]
}

// The version decides when one side holds no file uuid, and an empty revision is the original one.
describe('tx.lifecycle.apply - an IED update given a base, the references compared on the version', () => {
	const testCases: SclTest.TestCases<ComparedCase> = {
		'BAY1_P1 records P1.icd 1 A without a file uuid, a base naming a file uuid, 1 A → templateBase compared, applied':
			{
				// the recorded reference holds no uuid (West): the base's uuid is not compared, version 1 A decides
				sourceXml: icdC5Version2,
				targetXml: projectWest,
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
						recorded: icdReference({ version: '1', revision: 'A', fileName: 'P1.icd' }),
					},
				],
				expectedQueries: [PTOC_QUERY],
			},
		'BAY1_P1 records the file uuid U 1 A, a 2007 B 4 base without a file uuid, 1 A → templateBase compared, applied':
			{
				// the base is a 2007B4 file: its file uuid reads empty by edition, the recorded uuid is not compared
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestNamingItself,
				baseXml: baseP1,
				expectedTemplateBases: [
					{
						status: 'compared',
						base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
						recorded: icdReference({
							version: '1',
							revision: 'A',
							fileName: 'P1.icd',
							fileUuid: FILE_UUID,
						}),
					},
				],
				expectedQueries: [PTOC_QUERY],
			},
		'BAY1_P1 records P1.icd 1 with an empty revision, a base of version 1 with no revision → templateBase compared, both the original revision, applied':
			{
				// recorded revision "" and the base's absent revision both read as the original one
				sourceXml: icdC5Version2,
				targetXml: projectWestVersion1WithoutRevision,
				baseXml: icdC5Version1NoRevision,
				expectedTemplateBases: [
					{
						status: 'compared',
						base: icdReference({
							version: '1',
							revision: '',
							fileName: BASE_FILE_NAME,
							fileUuid: FILE_UUID,
						}),
						recorded: icdReference({ version: '1', revision: '', fileName: 'P1.icd' }),
					},
				],
				expectedQueries: [PTOC_QUERY],
			},
		'BAY1_P1 records the ICD 1 A then an IID 2 A, version 1 of the ICD given as the base → templateBase compared, recorded the ICD reference, applied':
			{
				// the update is of an ICD: the last reference of that type is compared, not the last one
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWestIcdThenIid,
				baseXml: baseP1,
				expectedTemplateBases: [
					{
						status: 'compared',
						base: icdReference({ version: '1', revision: 'A', fileName: BASE_FILE_NAME }),
						recorded: icdReference({ version: '1', revision: 'A', fileName: 'P1.icd' }),
					},
				],
				expectedQueries: [PTOC_QUERY],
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

type ChainStep = {
	sourceXml: string
	baseXml: string
	expectedTemplateBases: TemplateBaseComparison[]
}

type ChainCase = SclTest.BaseXmlTestCase & {
	/** The updates applied one after the other. */
	appliedSteps: ChainStep[]
	/** The last update, only reported: it compares with the reference the applied ones left last. */
	finalStep: ChainStep
}

const VERSION_1_BASE = icdReference({
	version: '1',
	revision: 'A',
	fileName: BASE_FILE_NAME,
})
const VERSION_2_BASE = icdReference({
	version: '2',
	revision: 'A',
	fileName: BASE_FILE_NAME,
})

// Each update records its version as the last reference: the next one compares with it.
describe('tx.lifecycle.apply - a chain of IED updates, each given the version the one before recorded', () => {
	const testCases: SclTest.TestCases<ChainCase> = {
		'BAY1_P1 updated to version 2 from 1, back to version 1 from 2, to version 2 again from 1 (reported only) → each templateBase compared, the last reference moved to the end':
			{
				// the sources hold no file uuid (2007B4): the device decides the IED; the second step re-applies
				// version 1 already recorded, which goes to the end, so the third step compares with 1 A again
				sourceXml: icdVersion2KeepingUuids,
				targetXml: projectWest,
				appliedSteps: [
					{
						sourceXml: icdVersion2KeepingUuids,
						baseXml: baseP1,
						expectedTemplateBases: [
							{
								status: 'compared',
								base: VERSION_1_BASE,
								recorded: icdReference({ version: '1', revision: 'A', fileName: 'P1.icd' }),
							},
						],
					},
					{
						sourceXml: baseP1,
						baseXml: icdVersion2KeepingUuids,
						expectedTemplateBases: [
							{
								status: 'compared',
								base: VERSION_2_BASE,
								recorded: icdReference({ version: '2', revision: 'A', fileName: 'P1.icd' }),
							},
						],
					},
				],
				finalStep: {
					sourceXml: icdVersion2KeepingUuids,
					baseXml: baseP1,
					expectedTemplateBases: [
						{
							status: 'compared',
							base: VERSION_1_BASE,
							recorded: icdReference({ version: '1', revision: 'A', fileName: 'P1.icd' }),
						},
					],
				},
				unexpectedQueries: [PTOC_QUERY],
			},
	}

	async function act(params: SclTest.ActParams<ChainCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		for (const step of testCase.appliedSteps) {
			const { lifecycle, report } = await reportBay1P1Update({ project, target, ...step })
			expect(templateBasesOf(report)).toEqual(step.expectedTemplateBases)
			await target.transaction(async function applyTheUpdate(tx) {
				// dialecte-allow act-repeats-call: the behaviour is the chain, each update recorded before the next one compares with it
				await tx.lifecycle.apply({
					...lifecycle,
					report,
					resolution: { decisions: atSuggestedAction(report) },
				})
			})
		}
		const { report } = await reportBay1P1Update({ project, target, ...testCase.finalStep })
		expect(templateBasesOf(report)).toEqual(testCase.finalStep.expectedTemplateBases)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
