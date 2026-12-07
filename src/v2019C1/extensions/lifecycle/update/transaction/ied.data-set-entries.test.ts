import baseXcbr1Ptrc1 from './fixtures/icd-p1-version-1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import baseXcbr1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdDropsPtrc1ConfAllowing2 from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-conf-allowing-2-lgos.xml?raw'
import icdDropsPtrc1Max1Allowing2 from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-conf-max-1-allowing-2-lgos.xml?raw'
import icdDropsPtrc1ModifyFalseAllowing2 from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-conf-modify-false-allowing-2-lgos.xml?raw'
import icdDropsPtrc1Conf from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-conf.xml?raw'
import icdDropsPtrc1FixAllowing2 from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-fix-allowing-2-lgos.xml?raw'
import icdDropsPtrc1NoBlockAllowing2 from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-no-control-block-without-services-allowing-2-lgos.xml?raw'
import icdDropsPtrc1NoServicesAllowing2 from './fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-without-services-allowing-2-lgos.xml?raw'
import icdHoldsOnlyXcbr1QFixAllowing2 from './fixtures/icd-p1-version-2-ds1-holding-only-the-xcbr1-q-entry-data-set-fix-allowing-2-lgos.xml?raw'
import icdSwapsPtrc1ConfAllowing2 from './fixtures/icd-p1-version-2-ds1-swapping-the-ptrc1-entry-for-the-xcbr1-q-entry-data-set-conf-allowing-2-lgos.xml?raw'
import icdSwapsPtrc1FixAllowing2 from './fixtures/icd-p1-version-2-ds1-swapping-the-ptrc1-entry-for-the-xcbr1-q-entry-data-set-fix-allowing-2-lgos.xml?raw'
import projectWestXcbr1Ptrc1 from './fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import { updateAndReadEntries } from './ied.data-set-entries.test-helpers'
import {
	GCB1_CONF_REV_20001,
	GCB1_CONF_REV_30001,
	PTRC1_ENTRY_PROJECT,
} from './ied.data-set-entries.test.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { DataSetEntriesCase } from './ied.data-set-entries.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

async function actEntries(
	params: SclTest.ActParams<DataSetEntriesCase>,
): Promise<SclTest.ActResult> {
	const { entries, warnings, forcedGroups } = await updateAndReadEntries(params)
	expect(entries).toEqual(params.testCase.expectedEntries)
	expect(warnings).toEqual(params.testCase.expectedWarnings ?? [])
	// each removal the device states is a group of its own the consumer cannot skip
	expect(forcedGroups).toBe(
		params.testCase.expectedEntries.filter((entry) => entry.startsWith('removed data-set-')).length,
	)
	return { assertOn: 'target' }
}

// Given no version the IED was placed from, an entry of a data set the device lets the system tool modify, that the
// newer version drops, is the project's to keep. Given the version, what it held and the newer version drops is removed,
// what the project added after it is kept. A data set the device fixes follows the newer version.
describe('tx.lifecycle.apply - the entries of a data set the device lets the system tool modify', () => {
	const testCases: SclTest.TestCases<DataSetEntriesCase> = {
		// version 2 drops the PTRC1 entry of DS1, GSESettings datSet Conf: the project holds the XCBR1 and PTRC1 entries
		'a modifiable data set, version 2 dropping an entry, no base → the entry listed as the project s, kept':
			{
				sourceXml: icdDropsPtrc1ConfAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['target-only data-set-modifiable'],
				expectedQueries: [PTRC1_ENTRY_PROJECT, GCB1_CONF_REV_20001],
			},
		// the same version 2 applied twice: the second apply changes no structure, gcb1 stays at 20001 (10001 of the file, raised once)
		'the same, applied twice → the entry kept, gcb1 raised once and not again': {
			sourceXml: icdDropsPtrc1Conf,
			targetXml: projectWestXcbr1Ptrc1,
			passes: 2,
			expectedEntries: ['target-only data-set-modifiable'],
			expectedQueries: [PTRC1_ENTRY_PROJECT, GCB1_CONF_REV_20001],
		},
		// base: version 1 holding the PTRC1 entry
		'the same, the version holding the entry as its base → the entry removed': {
			sourceXml: icdDropsPtrc1ConfAllowing2,
			targetXml: projectWestXcbr1Ptrc1,
			baseXml: baseXcbr1Ptrc1,
			expectedEntries: ['removed -'],
			unexpectedQueries: [PTRC1_ENTRY_PROJECT],
		},
		// base: version 1 of the plain ICD, whose DS1 never held the PTRC1 entry
		'the same, a base that never held the entry (the project added it) → the entry listed as the project s, kept':
			{
				sourceXml: icdDropsPtrc1ConfAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				baseXml: baseXcbr1,
				expectedEntries: ['target-only data-set-modifiable'],
				expectedQueries: [PTRC1_ENTRY_PROJECT, GCB1_CONF_REV_20001],
			},
		// version 2 drops the PTRC1 entry of DS1, GSESettings datSet Fix: the device fixes the data set
		'a data set the device fixes, version 2 dropping an entry, no base → the entry removed': {
			sourceXml: icdDropsPtrc1FixAllowing2,
			targetXml: projectWestXcbr1Ptrc1,
			expectedEntries: ['removed data-set-fixed'],
			expectedWarnings: ['data-set-entries-removed data-set-fixed'],
			unexpectedQueries: [PTRC1_ENTRY_PROJECT],
		},
		// version 2 drops the PTRC1 entry, ConfDataSet modify false
		'ConfDataSet modify false, version 2 dropping an entry → the entry removed': {
			sourceXml: icdDropsPtrc1ModifyFalseAllowing2,
			targetXml: projectWestXcbr1Ptrc1,
			expectedEntries: ['removed data-set-fixed'],
			expectedWarnings: ['data-set-entries-removed data-set-fixed'],
			unexpectedQueries: [PTRC1_ENTRY_PROJECT],
		},
		// DS1 stays within its ConfDataSet maxAttributes of 1 only without the project's second entry
		'ConfDataSet maxAttributes 1, keeping the project s entry would make two → the entry removed, listed over the maximum':
			{
				sourceXml: icdDropsPtrc1Max1Allowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['removed data-set-over-max'],
				expectedWarnings: ['data-set-entries-removed data-set-over-max'],
				unexpectedQueries: [PTRC1_ENTRY_PROJECT],
			},
		// version 2 carries version 1's uuids, so the entry it adds names the project's XCBR1; its gcb1 stands at confRev 20001
		'a modifiable data set, version 2 adding an entry and dropping the project s → the entry added, the project s kept, gcb1 raised above both revisions':
			{
				sourceXml: icdSwapsPtrc1ConfAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['added -', 'target-only data-set-modifiable'],
				expectedQueries: [PTRC1_ENTRY_PROJECT, GCB1_CONF_REV_30001],
			},
		// the same version 2 with GSESettings datSet Fix: the data set structure is the device's
		'a data set the device fixes, the same version 2 → the entries are version 2 s, gcb1 takes its revision':
			{
				sourceXml: icdSwapsPtrc1FixAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['added -', 'removed data-set-fixed'],
				expectedWarnings: ['data-set-entries-removed data-set-fixed'],
				expectedQueries: [GCB1_CONF_REV_20001],
				unexpectedQueries: [PTRC1_ENTRY_PROJECT],
			},
		// the same version 2 with every decision group skipped: the device's structure is not the consumer's to skip
		'a data set the device fixes, version 2 dropping an entry, every group skipped → the entry removed all the same':
			{
				sourceXml: icdDropsPtrc1FixAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				skipEveryGroup: true,
				expectedEntries: ['removed data-set-fixed'],
				expectedWarnings: ['data-set-entries-removed data-set-fixed'],
				unexpectedQueries: [PTRC1_ENTRY_PROJECT],
			},
		// the same, the most entries the data set may hold passed: skipped, the data set holds the file's entries only
		'ConfDataSet maxAttributes 1, every group skipped → the entry removed all the same': {
			sourceXml: icdDropsPtrc1Max1Allowing2,
			targetXml: projectWestXcbr1Ptrc1,
			skipEveryGroup: true,
			expectedEntries: ['removed data-set-over-max'],
			expectedWarnings: ['data-set-entries-removed data-set-over-max'],
			unexpectedQueries: [PTRC1_ENTRY_PROJECT],
		},
		// version 2 holds only the XCBR1 q entry: the project's XCBR1 stVal and PTRC1 entries both go, one warning
		'a data set the device fixes, version 2 dropping two entries → both removed, the data set told once':
			{
				sourceXml: icdHoldsOnlyXcbr1QFixAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['added -', 'removed data-set-fixed', 'removed data-set-fixed'],
				expectedWarnings: ['data-set-entries-removed data-set-fixed'],
				unexpectedQueries: [PTRC1_ENTRY_PROJECT],
			},
		// no Services: a control block names DS1, whose datSet defaults to Fix
		'no Services, a control block naming the data set, version 2 dropping an entry → the entry removed':
			{
				sourceXml: icdDropsPtrc1NoServicesAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['removed data-set-fixed'],
				expectedWarnings: ['data-set-entries-removed data-set-fixed'],
				unexpectedQueries: [PTRC1_ENTRY_PROJECT],
			},
		// no Services and no control block naming DS1: ConfDataSet absent, the existing data set may be modified
		'no Services, no control block naming the data set, version 2 dropping an entry → the entry kept':
			{
				sourceXml: icdDropsPtrc1NoBlockAllowing2,
				targetXml: projectWestXcbr1Ptrc1,
				expectedEntries: ['target-only data-set-modifiable'],
				expectedQueries: [PTRC1_ENTRY_PROJECT],
			},
		// base: version 1 of the plain ICD, whose DS1 never held the PTRC1 entry the project added
		'ConfDataSet maxAttributes 1 given a base that never held the project s entry → the entry removed, listed over the maximum':
			{
				sourceXml: icdDropsPtrc1Max1Allowing2,
				targetXml: projectWestXcbr1Ptrc1,
				baseXml: baseXcbr1,
				expectedEntries: ['removed data-set-over-max'],
				expectedWarnings: ['data-set-entries-removed data-set-over-max'],
				unexpectedQueries: [PTRC1_ENTRY_PROJECT],
			},
	}
	runSclTestCases.withExport({ testCases, act: actEntries })
})
