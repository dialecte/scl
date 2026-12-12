import baseNamePlate from './fixtures/icd-p1-version-1-name-plate-limit-3.xml?raw'
import icdNamePlateAddedValue from './fixtures/icd-p1-version-2-name-plate-added-value.xml?raw'
import icdNamePlateConfigurationValueDiffers from './fixtures/icd-p1-version-2-name-plate-configuration-value-differs.xml?raw'
import icdNamePlateDeviceParameterSet from './fixtures/icd-p1-version-2-name-plate-device-parameter-set.xml?raw'
import icdNamePlateLimit3Ceiling1 from './fixtures/icd-p1-version-2-name-plate-limit-3-ceiling-1.xml?raw'
import icdNamePlateParametersUnchanged from './fixtures/icd-p1-version-2-name-plate-parameters-unchanged.xml?raw'
import icdNamePlateProjectRevisionAbove from './fixtures/icd-p1-version-2-name-plate-project-revision-above.xml?raw'
import icdNamePlateSettingDiffers from './fixtures/icd-p1-version-2-name-plate-setting-differs.xml?raw'
import icdNamePlateSettingEdition from './fixtures/icd-p1-version-2-name-plate-setting-edition.xml?raw'
import icdNamePlateSettingGroup from './fixtures/icd-p1-version-2-name-plate-setting-group.xml?raw'
import icdNamePlateStructMember from './fixtures/icd-p1-version-2-name-plate-struct-member.xml?raw'
import icdNamePlateValueOutsideEnumeration from './fixtures/icd-p1-version-2-name-plate-value-outside-enumeration.xml?raw'
import icdNamePlateValuesEqual from './fixtures/icd-p1-version-2-name-plate-values-equal.xml?raw'
import icdNamePlateXcbrWithoutValRev from './fixtures/icd-p1-version-2-name-plate-xcbr-without-val-rev.xml?raw'
import projectNamePlateAddedValue from './fixtures/project-west-with-bay1-p1-name-plate-added-value.xml?raw'
import projectNamePlateConfigurationValueDiffers from './fixtures/project-west-with-bay1-p1-name-plate-configuration-value-differs.xml?raw'
import projectNamePlateDeviceParameterSet from './fixtures/project-west-with-bay1-p1-name-plate-device-parameter-set.xml?raw'
import projectNamePlateLimit3 from './fixtures/project-west-with-bay1-p1-name-plate-limit-3.xml?raw'
import projectNamePlateParametersUnchanged from './fixtures/project-west-with-bay1-p1-name-plate-parameters-unchanged.xml?raw'
import projectNamePlateProjectRevisionAbove from './fixtures/project-west-with-bay1-p1-name-plate-project-revision-above.xml?raw'
import projectNamePlateSettingDiffers from './fixtures/project-west-with-bay1-p1-name-plate-setting-differs.xml?raw'
import projectNamePlateSettingEdition from './fixtures/project-west-with-bay1-p1-name-plate-setting-edition.xml?raw'
import projectNamePlateSettingGroup from './fixtures/project-west-with-bay1-p1-name-plate-setting-group.xml?raw'
import projectNamePlateStructMember from './fixtures/project-west-with-bay1-p1-name-plate-struct-member.xml?raw'
import projectNamePlateValueOutsideEnumeration from './fixtures/project-west-with-bay1-p1-name-plate-value-outside-enumeration.xml?raw'
import projectNamePlateValuesEqual from './fixtures/project-west-with-bay1-p1-name-plate-values-equal.xml?raw'
import projectNamePlateXcbrWithoutValRev from './fixtures/project-west-with-bay1-p1-name-plate-xcbr-without-val-rev.xml?raw'
import { updateAndRead } from './ied.system-settings.test-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RevisionCase } from './ied.system-settings.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

async function actRevisions(params: SclTest.ActParams<RevisionCase>): Promise<SclTest.ActResult> {
	const { kept, takenOver, textChanges } = await updateAndRead(params)
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(textChanges).toEqual(params.testCase.expectedTextChanges)
	expect(takenOver).toEqual([])
	return { assertOn: 'target' }
}

async function actKeepingLimit(
	params: SclTest.ActParams<RevisionCase>,
): Promise<SclTest.ActResult> {
	const { kept, takenOver, textChanges } = await updateAndRead({ ...params, keeps: 'limit' })
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(textChanges).toEqual(params.testCase.expectedTextChanges)
	expect(takenOver).toEqual([])
	return { assertOn: 'target' }
}

async function actTakingOverLimit(
	params: SclTest.ActParams<RevisionCase>,
): Promise<SclTest.ActResult> {
	const { kept, takenOver, textChanges } = await updateAndRead({ ...params, takesOver: 'limit' })
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(textChanges).toEqual(params.testCase.expectedTextChanges)
	expect(takenOver).toEqual(['Val'])
	return { assertOn: 'target' }
}

// A value the project keeps different from the newer version's, while the update writes other values the same
// revision counts, makes a new parameter set: the revision of its logical node and of the LN0 becomes the greater of the
// project's and the version's plus 10000, and the report lists it as the change. paramRev counts setting values
// (SP, SE, SG), valRev configuration values (CF). When the update writes none, the project's values and revision stay.
describe('tx.lifecycle.apply - a name plate revision raised by a value the project kept different', () => {
	const testCases: SclTest.TestCases<RevisionCase> = {
		'limit (SP) kept 5 against 7, ceiling changed → paramRev of XCBR and LN0 10003, valRev as written 3':
			{
				sourceXml: icdNamePlateSettingDiffers,
				targetXml: projectNamePlateSettingDiffers,
				expectedKept: ['Val text settable-value'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
		'setting (CF) kept 1 against 2, fixed changed → valRev of XCBR and LN0 10003, paramRev as written 3':
			{
				sourceXml: icdNamePlateConfigurationValueDiffers,
				targetXml: projectNamePlateConfigurationValueDiffers,
				expectedKept: ['Val text settable-value'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="10003"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="10003"]]',
				],
			},
		'limit (SE) kept → paramRev raised': {
			sourceXml: icdNamePlateSettingEdition,
			targetXml: projectNamePlateSettingEdition,
			expectedKept: ['Val text settable-value'],
			expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
			],
		},
		'limit (SG, Val of setting group 1) kept → paramRev raised': {
			sourceXml: icdNamePlateSettingGroup,
			targetXml: projectNamePlateSettingGroup,
			expectedKept: ['Val text settable-value'],
			expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
			],
		},
		'a member of a structure (SP) kept → paramRev raised by the constraint of its structure': {
			sourceXml: icdNamePlateStructMember,
			targetXml: projectNamePlateStructMember,
			expectedKept: ['Val text settable-value'],
			expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
			],
		},
		'paramRev 20000 above the version s 3, limit kept, ceiling changed → the greater plus 10000: 30000':
			{
				sourceXml: icdNamePlateProjectRevisionAbove,
				targetXml: projectNamePlateProjectRevisionAbove,
				expectedKept: ['Val text settable-value'],
				expectedTextChanges: [
					'Val 1→2',
					'Val 1→3',
					'Val 1→3',
					'Val 20000→30000',
					'Val 20000→30000',
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="30000"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="30000"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
		'XCBR stating no valRev, setting kept, fixed changed → no valRev created on XCBR, LN0 valRev 10003':
			{
				sourceXml: icdNamePlateXcbrWithoutValRev,
				targetXml: projectNamePlateXcbrWithoutValRev,
				expectedKept: ['Val text settable-value'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="10003"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][not(default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"])]',
				],
			},
		'limit kept, the version changes no other value → the project s revisions stay, listed parameters-unchanged':
			{
				sourceXml: icdNamePlateParametersUnchanged,
				targetXml: projectNamePlateParametersUnchanged,
				expectedKept: [
					'Val text parameters-unchanged',
					'Val text parameters-unchanged',
					'Val text settable-value',
				],
				expectedTextChanges: ['Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="1"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="1"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
		'XCBR keeping limit, the PTRC changing its ceiling → the LN0 of the device raised, XCBR keeping its revision':
			{
				sourceXml: icdNamePlateDeviceParameterSet,
				targetXml: projectNamePlateDeviceParameterSet,
				expectedKept: ['Val text parameters-unchanged', 'Val text settable-value'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="1"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
		'the version adding a ceiling to the XCBR keeping limit → paramRev of XCBR and LN0 raised': {
			sourceXml: icdNamePlateAddedValue,
			targetXml: projectNamePlateAddedValue,
			expectedKept: ['Val text settable-value'],
			expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→3', 'Val 1→3'],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
			],
		},
		'mode stating a value its enumeration does not allow, limit kept → the version s mode written, paramRev of XCBR and LN0 raised':
			{
				sourceXml: icdNamePlateValueOutsideEnumeration,
				targetXml: projectNamePlateValueOutsideEnumeration,
				expectedKept: ['Val text settable-value'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→3', 'Val 1→3', 'Val standby→on'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
		'values equal, revisions 1 and the version stating 3 → 3 written, no raise': {
			sourceXml: icdNamePlateValuesEqual,
			targetXml: projectNamePlateValuesEqual,
			expectedKept: [],
			expectedTextChanges: ['Val 1→3', 'Val 1→3', 'Val 1→3', 'Val 1→3'],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actRevisions })
})

// A value the consumer takes over is written as the version's: the project keeps none different, nothing is raised.
describe('tx.lifecycle.apply - a name plate revision and a value taken over', () => {
	const testCases: SclTest.TestCases<RevisionCase> = {
		'limit taken over, ceiling changed → limit 7 written, the version s revisions written, none raised':
			{
				sourceXml: icdNamePlateSettingDiffers,
				targetXml: projectNamePlateSettingDiffers,
				expectedKept: [],
				expectedTextChanges: ['Val 1→2', 'Val 1→3', 'Val 1→3', 'Val 1→3', 'Val 1→3', 'Val 5→7'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="limit"][default:Val="7"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actTakingOverLimit })
})

// Given the version the IED was placed from, a limit both the project and the newer version changed is a conflict the
// consumer keeps the project's value of: the revisions count it as kept.
describe('tx.lifecycle.apply - a name plate revision raised by a limit the project kept against the newer version', () => {
	const testCases: SclTest.TestCases<RevisionCase> = {
		'the project changed limit 3 of the version the IED was placed from to 5 and kept it, the newer version 7 → the same revisions raised':
			{
				sourceXml: icdNamePlateSettingDiffers,
				targetXml: projectNamePlateSettingDiffers,
				baseXml: baseNamePlate,
				expectedKept: ['Val text changed-on-both-sides'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actKeepingLimit })
})

// Given the version the IED was placed from, the revisions follow what the update writes of the settable values: a limit
// only the newer version changed is written, so the name plate's revision is the file's; a limit only the project changed
// is kept and, with nothing written the revision counts, so is the project's revision.
describe('tx.lifecycle.apply - a name plate revision, given the version the IED was placed from', () => {
	const testCases: SclTest.TestCases<RevisionCase> = {
		'limit (SP) left at 3 by the project, version 2 limit 7 → the limit written, paramRev as the file gives it (3)':
			{
				sourceXml: icdNamePlateSettingDiffers,
				targetXml: projectNamePlateLimit3,
				baseXml: baseNamePlate,
				expectedKept: [],
				expectedTextChanges: ['Val 1→2', 'Val 1→3', 'Val 1→3', 'Val 1→3', 'Val 1→3', 'Val 3→7'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				],
			},
		'limit (SP) set to 5 by the project, version 2 leaving the limit at 3 and the rest → the limit kept, the revisions as the project has them':
			{
				sourceXml: icdNamePlateLimit3Ceiling1,
				targetXml: projectNamePlateSettingDiffers,
				baseXml: baseNamePlate,
				expectedKept: [
					'Val text parameters-unchanged',
					'Val text parameters-unchanged',
					'Val text project-change',
				],
				expectedTextChanges: ['Val 1→3', 'Val 1→3'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="1"]]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actRevisions })
})
