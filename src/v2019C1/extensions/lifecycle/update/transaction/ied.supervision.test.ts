import baseXcbr1Ptrc1 from './fixtures/icd-p1-version-1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import icdLgos1Dropped from './fixtures/icd-p1-version-2-lgos1-dropped.xml?raw'
import icdSetSrcRefGcb2 from './fixtures/icd-p1-version-2-lgos1-set-src-ref-gcb2.xml?raw'
import projectWestXcbr1Ptrc1 from './fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import projectSetSrcRefGcb1 from './fixtures/project-west-with-bay1-p1-lgos1-set-src-ref-gcb1.xml?raw'
import { updateAndReadSupervision } from './ied.supervision.test-helpers'
import {
	LGOS1_PROJECT,
	LN0_PARAM_REV_10001,
	LGOS2_PROJECT,
	SET_SRC_REF_GCB1,
	SET_SRC_REF_GCB2,
} from './ied.supervision.test.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SupervisionCase } from './ied.supervision.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

async function actSupervision(
	params: SclTest.ActParams<SupervisionCase>,
): Promise<SclTest.ActResult> {
	const supervision = await updateAndReadSupervision(params)
	expect(supervision).toEqual(params.testCase.expectedSupervision)
	return { assertOn: 'target' }
}

// Given no version the IED was placed from, a consumer keeping the project's supervision leaves a supervision logical
// node the newer file drops; following the file (the default) removes it. Given the version, the choice is ignored.
describe('tx.lifecycle.apply - the supervision of an IED the update finds dropped by the newer file', () => {
	const testCases: SclTest.TestCases<SupervisionCase> = {
		// version 2 holds no LGOS1: BAY1_P1's LGOS1 carries the template lineage, its LGOS2 is the project's
		'LGOS1 dropped, no base, the supervision following the file → LGOS1 removed, the project s LGOS2 listed its own':
			{
				sourceXml: icdLgos1Dropped,
				targetXml: projectWestXcbr1Ptrc1,
				expectedSupervision: ['removed -', 'target-only -'],
				unexpectedQueries: [LGOS1_PROJECT],
				expectedQueries: [LGOS2_PROJECT],
			},
		// the same version 2: LGOS1 dropped
		'the same, the project s supervision kept → LGOS1 and LGOS2 both listed the project s, kept': {
			sourceXml: icdLgos1Dropped,
			targetXml: projectWestXcbr1Ptrc1,
			supervision: 'keep-project',
			expectedSupervision: ['target-only supervision', 'target-only supervision'],
			expectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
		},
		// base: version 1, which held LGOS1
		'the same given the version the IED was placed from → the choice ignored, LGOS1 removed': {
			sourceXml: icdLgos1Dropped,
			targetXml: projectWestXcbr1Ptrc1,
			baseXml: baseXcbr1Ptrc1,
			supervision: 'keep-project',
			expectedSupervision: ['removed -', 'target-only -'],
			unexpectedQueries: [LGOS1_PROJECT],
			expectedQueries: [LGOS2_PROJECT],
		},
		// version 2 sets LGOS1's setSrcRef to gcb2 (the project's names gcb1) and changes XCBR1's param (SP): the setSrcRef
		// kept beside a written setting makes a new parameter set, the device's paramRev goes from 1 to 10001
		'LGOS1 holding another setSrcRef than the file, the supervision kept → the project s setSrcRef kept, listed supervision':
			{
				sourceXml: icdSetSrcRefGcb2,
				targetXml: projectSetSrcRefGcb1,
				supervision: 'keep-project',
				expectedSupervision: ['Val supervision', 'target-only supervision'],
				expectedQueries: [SET_SRC_REF_GCB1, LN0_PARAM_REV_10001],
				unexpectedQueries: [SET_SRC_REF_GCB2],
			},
	}

	runSclTestCases.withExport({ testCases, act: actSupervision })
})
