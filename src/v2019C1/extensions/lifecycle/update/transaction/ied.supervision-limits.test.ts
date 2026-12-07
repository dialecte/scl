import baseXcbr1Ptrc1 from './fixtures/icd-p1-version-1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import icdGainingLgos2Allowing2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-2-lgos.xml?raw'
import icdGainingLgos2Allowing3 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import icdLgos1AndLgos2Allowing1 from './fixtures/icd-p1-version-2-lgos1-and-lgos2-allowing-1-lgos.xml?raw'
import icdLgos1AndLsvs2 from './fixtures/icd-p1-version-2-lgos1-and-lsvs2-allowing-5-go-0-sv.xml?raw'
import icdLgos1Dropped2 from './fixtures/icd-p1-version-2-lgos1-dropped-allowing-2-lgos.xml?raw'
import icdLgos1Allowing1 from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-1-lgos.xml?raw'
import icdLgos1Allowing2 from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-2-lgos.xml?raw'
import icdLgos1 from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import icdLgos1TwoAccessPoints from './fixtures/icd-p1-version-2-lgos1-in-two-access-points-allowing-2-lgos.xml?raw'
import icdLgos1TwoAccessPointsApLimits from './fixtures/icd-p1-version-2-lgos1-in-two-access-points-declaring-max-go-3-and-1.xml?raw'
import icdLgos1TypeB from './fixtures/icd-p1-version-2-lgos1-of-type-p1-lgos-b-allowing-2-lgos.xml?raw'
import icdLgos1Renamed from './fixtures/icd-p1-version-2-lgos1-of-type-p1-lgos-renamed-allowing-2-lgos.xml?raw'
import icdLgos3Allowing1 from './fixtures/icd-p1-version-2-lgos3-allowing-1-lgos.xml?raw'
import projectWestWithoutLgos2 from './fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries-without-its-own-lgos2.xml?raw'
import projectWest from './fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import projectLgos2AndLsvs3 from './fixtures/project-west-with-bay1-p1-own-lgos2-and-lsvs3.xml?raw'
import projectTwoAccessPoints from './fixtures/project-west-with-bay1-p1-two-access-points-each-with-an-lgos1-and-an-own-lgos2.xml?raw'
import { updateAndReadLimits } from './ied.supervision-limits.test-helpers'
import {
	LGOS1_PROJECT,
	LGOS2_PROJECT,
	LGOS_COUNT_2,
	LGOS_COUNT_3,
	LGOS_COUNT_TWO_IN_IED,
	LGOS3_FILE,
	OWN_LGOS,
	OWN_LGOS_AS_3,
	OWN_LSVS,
} from './ied.supervision-limits.test.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SupervisionLimitsCase } from './ied.supervision-limits.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

async function actLimits(
	params: SclTest.ActParams<SupervisionLimitsCase>,
): Promise<SclTest.ActResult> {
	const { supervision, warnings } = await updateAndReadLimits(params)
	expect(supervision).toEqual(params.testCase.expectedSupervision)
	expect(warnings).toEqual(params.testCase.expectedWarnings)
	return { assertOn: 'target' }
}

// The IED's SupSubscription (maxGo for LGOS, maxSv for LSVS) states which supervision logical nodes the system tool may
// hold: none of its own when the element or the maximum is absent or 0, up to the maximum otherwise, each of the type of
// one the file has in the same device. BAY1_P1 holds LGOS1 (the template's) and its own LGOS2, no lineage.
describe('tx.lifecycle.apply - the supervision logical nodes the IED allows the system tool', () => {
	const testCases: SclTest.TestCases<SupervisionLimitsCase> = {
		// s1: the file declares no SupSubscription: only its own LGOS1 is allowed
		'no SupSubscription → the project s own LGOS2 removed, not admitted, nothing to warn of': {
			sourceXml: icdLgos1,
			targetXml: projectWest,
			expectedSupervision: ['removed supervision-not-admitted'],
			expectedWarnings: [],
			expectedQueries: [LGOS1_PROJECT],
			unexpectedQueries: [LGOS2_PROJECT],
		},
		// s2: maxGo 2, the file's LGOS1 and the project's own LGOS2 make two
		'maxGo 2, the file s LGOS1 and the project s own LGOS2 → both written, nothing to warn of': {
			sourceXml: icdLgos1Allowing2,
			targetXml: projectWest,
			expectedSupervision: ['target-only -'],
			expectedWarnings: [],
			expectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
		},
		// s3: maxGo 1, the file's LGOS1 takes the only place
		'maxGo 1, the file s LGOS1 → the project s own LGOS2 removed past the maximum, warned': {
			sourceXml: icdLgos1Allowing1,
			targetXml: projectWest,
			expectedSupervision: ['removed supervision-over-max'],
			expectedWarnings: ['supervision-over-max LGOS 1 1'],
			expectedQueries: [LGOS1_PROJECT],
			unexpectedQueries: [LGOS2_PROJECT],
		},
		// s4: maxGo 5 and maxSv 0: the project's own LGOS2 is allowed, its own LSVS3 is not; the file adds its LSVS2
		'maxGo 5, maxSv 0 → the own LGOS2 written, the own LSVS3 removed, not admitted': {
			sourceXml: icdLgos1AndLsvs2,
			targetXml: projectLgos2AndLsvs3,
			expectedSupervision: ['added -', 'removed supervision-not-admitted', 'target-only -'],
			expectedWarnings: [],
			expectedQueries: [LGOS2_PROJECT],
			unexpectedQueries: [OWN_LSVS],
		},
		// s5: the file drops its LGOS1 and declares maxGo 2: the project's LGOS1 stays as the one the IED must hold, and
		// the own LGOS2 of its type fits beside it
		'maxGo 2, the file dropping its only LGOS → the project s LGOS1 kept, warned; the own LGOS2 admitted beside it':
			{
				sourceXml: icdLgos1Dropped2,
				targetXml: projectWest,
				expectedSupervision: ['target-only -', 'target-only supervision'],
				expectedWarnings: ['supervision-last-removed LGOS'],
				expectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
			},
		// s6: the file holds two LGOS and declares maxGo 1: the device ships more than it declares
		'maxGo 1, the file s own two LGOS → both written, warned': {
			sourceXml: icdLgos1AndLgos2Allowing1,
			targetXml: projectWestWithoutLgos2,
			expectedSupervision: ['added -'],
			expectedWarnings: ['supervision-over-max LGOS 1 2'],
			expectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
		},
		// s7: given the version the IED was placed from, the maximum still holds on what is written
		'maxGo 1, given the version the IED was placed from → the own LGOS2 removed past the maximum, warned':
			{
				sourceXml: icdLgos1Allowing1,
				targetXml: projectWest,
				baseXml: baseXcbr1Ptrc1,
				expectedSupervision: ['removed supervision-over-max'],
				expectedWarnings: ['supervision-over-max LGOS 1 1'],
				expectedQueries: [LGOS1_PROJECT],
				unexpectedQueries: [LGOS2_PROJECT],
			},
		// s8: the file's LGOS1 is of P1_LGOS_B, which holds a GoCBRef P1_LGOS lacks: no instance of the own LGOS2's type remains
		'the file s LGOS of another type than the own LGOS2 s → the own LGOS2 removed, not admitted': {
			sourceXml: icdLgos1TypeB,
			targetXml: projectWest,
			expectedSupervision: ['removed supervision-not-admitted'],
			expectedWarnings: [],
			unexpectedQueries: [LGOS2_PROJECT],
		},
		// s8: the file's LGOS1 is of P1_LGOS_RENAMED, the same content as the P1_LGOS the own LGOS2 references: the same type
		'the file s LGOS of the type the own LGOS2 s holds under another id → the own LGOS2 written, nothing to warn of':
			{
				sourceXml: icdLgos1Renamed,
				targetXml: projectWest,
				expectedSupervision: ['target-only -'],
				expectedWarnings: [],
				expectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
			},
		// the maximum is the IED's: maxGo 2 on the IED, an LGOS1 of the file in each of two access points, and an own LGOS2
		// in each: the file's two fill it, both own ones go, one warning for the IED
		'maxGo 2 on the IED, two access points each holding an LGOS1 and an own LGOS2 → both own removed past the maximum, one warning':
			{
				sourceXml: icdLgos1TwoAccessPoints,
				targetXml: projectTwoAccessPoints,
				expectedSupervision: ['removed supervision-over-max', 'removed supervision-over-max'],
				expectedWarnings: ['supervision-over-max LGOS 2 2'],
				expectedQueries: [LGOS_COUNT_TWO_IN_IED],
			},
		// no SupSubscription at the IED: the access points declare maxGo 3 and 1, the lowest applies, so the file's two
		// LGOS (one per access point) pass it and both own LGOS2 go
		'no IED-level SupSubscription, two access points declaring maxGo 3 and 1 → the lowest applies, both own removed, one warning':
			{
				sourceXml: icdLgos1TwoAccessPointsApLimits,
				targetXml: projectTwoAccessPoints,
				expectedSupervision: ['removed supervision-over-max', 'removed supervision-over-max'],
				expectedWarnings: ['supervision-over-max LGOS 1 2'],
				expectedQueries: [LGOS_COUNT_TWO_IN_IED],
			},
		// keep-project, maxGo 1, the file holding an LGOS3: the file's one fills the maximum, the kept LGOS1 and the own
		// LGOS2 go
		'keep-project, maxGo 1, the file holding an LGOS3 → the kept LGOS1 and the own LGOS2 removed past the maximum, warned':
			{
				sourceXml: icdLgos3Allowing1,
				targetXml: projectWest,
				supervision: 'keep-project',
				expectedSupervision: [
					'added -',
					'removed supervision-over-max',
					'removed supervision-over-max',
				],
				expectedWarnings: ['supervision-over-max LGOS 1 1'],
				expectedQueries: [LGOS3_FILE],
				unexpectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
			},
		// keep-project, maxGo 2, the file holding no LGOS: the project's LGOS1 is kept by the choice, so no last one is
		// kept for the IED (no warning), the own LGOS2 is kept by the choice as well
		'keep-project, maxGo 2, the file holding no LGOS → the project s LGOS1 kept by the choice, no warning':
			{
				sourceXml: icdLgos1Dropped2,
				targetXml: projectWest,
				supervision: 'keep-project',
				expectedSupervision: ['target-only supervision', 'target-only supervision'],
				expectedWarnings: [],
				expectedQueries: [LGOS1_PROJECT, LGOS2_PROJECT],
			},
		// s9: the file gains an LGOS2 where the project's own LGOS2 stands: renumbered LGOS3, three under maxGo 3
		'maxGo 3, the file gaining the LGOS2 the own one holds → the own LGOS renumbered 3 and admitted':
			{
				sourceXml: icdGainingLgos2Allowing3,
				targetXml: projectWest,
				expectedSupervision: ['added -', 'added -', 'added -', 'removed -', 'target-only -'],
				expectedWarnings: [],
				expectedQueries: [OWN_LGOS_AS_3, LGOS_COUNT_3],
			},
		// s9: the same under maxGo 2: the file's two take both places, the renumbered own LGOS goes
		'maxGo 2, the file gaining the LGOS2 the own one holds → the renumbered own LGOS removed past the maximum, warned':
			{
				sourceXml: icdGainingLgos2Allowing2,
				targetXml: projectWest,
				expectedSupervision: [
					'added -',
					'added -',
					'added -',
					'removed -',
					'removed supervision-over-max',
				],
				expectedWarnings: ['supervision-over-max LGOS 2 2'],
				expectedQueries: [LGOS_COUNT_2],
				unexpectedQueries: [OWN_LGOS],
			},
	}

	runSclTestCases.withExport({ testCases, act: actLimits })
})
