import icdConfigurationValueDiffers from './fixtures/icd-p1-version-2-name-plate-configuration-value-differs.xml?raw'
import icdSettingDiffers from './fixtures/icd-p1-version-2-name-plate-setting-differs.xml?raw'
import projectLn0ParamRevOnePast from './fixtures/project-west-with-bay1-p1-name-plate-ln0-param-rev-one-past-the-bound.xml?raw'
import projectParamRevAtBound from './fixtures/project-west-with-bay1-p1-name-plate-param-rev-at-the-bound.xml?raw'
import projectParamRevBeyondInt32 from './fixtures/project-west-with-bay1-p1-name-plate-param-rev-beyond-int32.xml?raw'
import projectParamRevOnePast from './fixtures/project-west-with-bay1-p1-name-plate-param-rev-one-past-the-bound.xml?raw'
import projectValRevOnePast from './fixtures/project-west-with-bay1-p1-name-plate-val-rev-one-past-the-bound.xml?raw'
import { updateAndReadRevisions } from './ied.revision-overflow.test-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { RevisionOverflowCase } from './ied.revision-overflow.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

async function actRevisions(
	params: SclTest.ActParams<RevisionOverflowCase>,
): Promise<SclTest.ActResult> {
	const { kept, textChanges, warnings } = await updateAndReadRevisions(params)
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(textChanges).toEqual(params.testCase.expectedTextChanges)
	expect(warnings).toEqual(params.testCase.expectedWarnings)
	return { assertOn: 'target' }
}

// paramRev and valRev are INT32 (7-3 name plate): a raise by 10000 is written while the result is a value INT32 holds
// (the greatest, 2147483647, included). Past it, or from a value INT32 does not hold, the revision is not raised: the
// project's value stays (the newer version's lower revision is not written either) and the report warns, once per
// name plate, with `overflow` or `invalid`.
describe('tx.lifecycle.apply - a name plate revision at the bound of INT32', () => {
	const testCases: SclTest.TestCases<RevisionOverflowCase> = {
		// the project's LLN0 and XCBR state paramRev 2147473647: a raise by 10000 gives the greatest INT32
		'paramRev 2147473647, limit kept → raised to 2147483647, the greatest INT32 holds': {
			sourceXml: icdSettingDiffers,
			targetXml: projectParamRevAtBound,
			expectedKept: ['Val text settable-value'],
			expectedTextChanges: [
				'Val 1→2',
				'Val 1→3',
				'Val 1→3',
				'Val 2147473647→2147483647',
				'Val 2147473647→2147483647',
			],
			expectedWarnings: [],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147483647"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147483647"]]',
			],
		},
		// the project's LLN0 and XCBR state paramRev 2147473648: a raise by 10000 would pass INT32
		'paramRev 2147473648, limit kept → not raised, the project s stays, one warning per name plate':
			{
				sourceXml: icdSettingDiffers,
				targetXml: projectParamRevOnePast,
				expectedKept: [
					'Val text revision-only-rises',
					'Val text revision-only-rises',
					'Val text settable-value',
				],
				expectedTextChanges: ['Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedWarnings: [
					'revision-not-raised paramRev 2147473648 overflow',
					'revision-not-raised paramRev 2147473648 overflow',
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147473648"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147473648"]]',
				],
			},
		// the project's LLN0 and XCBR state valRev 2147473648: a raise by 10000 would pass INT32
		'valRev 2147473648, setting (CF) kept → not raised, the project s stays, one warning per name plate':
			{
				sourceXml: icdConfigurationValueDiffers,
				targetXml: projectValRevOnePast,
				expectedKept: [
					'Val text revision-only-rises',
					'Val text revision-only-rises',
					'Val text settable-value',
				],
				expectedTextChanges: ['Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedWarnings: [
					'revision-not-raised valRev 2147473648 overflow',
					'revision-not-raised valRev 2147473648 overflow',
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="2147473648"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="2147473648"]]',
				],
			},
		// only the project's LLN0 states paramRev 2147473648, its XCBR states 1
		'only the LN0 at 2147473648, limit kept → the XCBR raised, the LN0 not raised and warned of once':
			{
				sourceXml: icdSettingDiffers,
				targetXml: projectLn0ParamRevOnePast,
				expectedKept: ['Val text revision-only-rises', 'Val text settable-value'],
				expectedTextChanges: ['Val 1→10003', 'Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedWarnings: ['revision-not-raised paramRev 2147473648 overflow'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147473648"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]]',
				],
			},
		// the project's LLN0 and XCBR state paramRev 2147483648, a whole number INT32 does not hold
		'paramRev 2147483648, a whole number INT32 does not hold → not raised (invalid), the project s stays':
			{
				sourceXml: icdSettingDiffers,
				targetXml: projectParamRevBeyondInt32,
				expectedKept: [
					'Val text revision-only-rises',
					'Val text revision-only-rises',
					'Val text settable-value',
				],
				expectedTextChanges: ['Val 1→2', 'Val 1→3', 'Val 1→3'],
				expectedWarnings: [
					'revision-not-raised paramRev 2147483648 invalid',
					'revision-not-raised paramRev 2147483648 invalid',
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147483648"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="2147483648"]]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: actRevisions })
})
