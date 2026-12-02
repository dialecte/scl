import describingInput from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-describing-the-disconnector-input.xml?raw'
import describingInputOnRevision from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-describing-the-disconnector-input.xml?raw'
import renamingCtrl from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renaming-ctrl-to-ctl.xml?raw'
import renumberingGooseWithBlocksWithoutDataSet from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renumbering-the-goose-application-and-a-control-block-without-a-data-set.xml?raw'
import renumberingGoose from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renumbering-the-goose-application.xml?raw'
import revised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import thirdRevision from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-sending-lphd.xml?raw'
import thirdRevisionWithPositionsOnBothDevices from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-with-a-data-set-named-positions-on-both-devices.xml?raw'
import projectNorthWithSub1 from '../../integration/ied/fixtures/project-north-with-bcu1-and-sub1-subscribing-to-it.xml?raw'
import projectNorth from '../../integration/ied/fixtures/project-north-with-bcu1-placed-from-the-template-first-revision.xml?raw'
import projectNorthPositionsOnBothDevices from '../../integration/ied/fixtures/project-north-with-sub1-subscribed-to-ptrc-through-position-goose-and-a-data-set-named-positions-on-the-protection-device.xml?raw'
import projectNorthSub1OnGoose from '../../integration/ied/fixtures/project-north-with-sub1-subscribed-to-ptrc-through-position-goose.xml?raw'
import projectNorthBlocksWithoutDataSet from '../../integration/ied/fixtures/project-north-with-the-goose-control-registering-sub1-and-a-second-one-without-a-data-set.xml?raw'
import projectNorthRegisteringSub1 from '../../integration/ied/fixtures/project-north-with-the-goose-control-registering-sub1.xml?raw'
import icdVersion2 from '../../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWestReadingOwnLgos from '../../update/transaction/fixtures/project-west-with-bay1-p1-reading-its-own-lgos2.xml?raw'
import { listGroups, sorted, updateReport } from './change-ownership.test-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { OwnershipCase } from './change-ownership.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// Each changed node of an IED update report, and each group, says which tool owns it and what of the IED tool's limits
// it touches; the flags are told only when the source is a file of an IED tool.
describe('query.lifecycle.report - who owns the changes of an IED update', () => {
	const testCases: SclTest.TestCases<OwnershipCase> = {
		'a value changed and a logical node dropped that only its own IED reads, an ICD → the value and the logical node ied-tool, no flag':
			{
				// BAY1_P1's version 2 drops PTRC1, which only its own LGOS2 reads, and changes a value
				sourceXml: icdVersion2,
				targetXml: projectWestReadingOwnLgos,
				sourceFileName: 'P1.icd',
				updates: 'bay1-p1',
				expected: [
					'added LN: ied-tool',
					'added LN: ied-tool',
					'added LN: ied-tool ! name',
					'modified IED: ied-tool',
					'modified Val: ied-tool',
					'removed LN: ied-tool',
					'target-only LN: ied-tool',
				],
			},
		'an input rebound, one dropped and the logical node SUB1 names dropped, an ICD → the inputs system-tool, data-flow; the dropped logical node ied-tool, referenced-data; the added one ied-tool':
			{
				// the revision rebinds an input by its service and drops PTRC, which an input of SUB1 names
				sourceXml: revised,
				targetXml: projectNorthWithSub1,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
					'removed ExtRef: system-tool ! data-flow',
					'removed LN: ied-tool ! referenced-data',
				],
			},
		'a logical node dropped that another IED subscribes to, the file an ISD → ied-tool, no flag, the removed input system-tool':
			{
				// the same revision and project, the file an ISD: the owners are told, the limits are not
				sourceXml: revised,
				targetXml: projectNorthWithSub1,
				sourceFileName: 'BCU_Template.isd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added LN: ied-tool',
					'added LNode: system-tool',
					'modified ExtRef: system-tool',
					'modified IED: ied-tool',
					'removed ExtRef: system-tool',
					'removed LN: ied-tool',
					'removed LNode: system-tool',
				],
			},
		'a logical node dropped that an LNode of the substation section is bound to, an ICD → ied-tool, referenced-data':
			{
				// PTRC is dropped, an LNode of LineProtection is bound to it, no other IED reads it
				sourceXml: revised,
				targetXml: projectNorth,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
					'removed LN: ied-tool ! referenced-data',
				],
			},
		'a logical device renamed, an ICD → ied-tool, name': {
			// the revision renames the device CTRL to CTL
			sourceXml: renamingCtrl,
			targetXml: projectNorthWithSub1,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: [
				'added LN: ied-tool',
				'modified ExtRef: system-tool ! data-flow',
				'modified IED: ied-tool',
				'modified LDevice: ied-tool ! name',
				'removed ExtRef: system-tool ! data-flow',
				'removed LN: ied-tool ! referenced-data',
			],
		},
		'a logical device renamed, an ISD → ied-tool, no flag': {
			// the same revision and project, the file an ISD
			sourceXml: renamingCtrl,
			targetXml: projectNorthWithSub1,
			sourceFileName: 'BCU_Template.isd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: [
				'added LN: ied-tool',
				'added LNode: system-tool',
				'modified ExtRef: system-tool',
				'modified IED: ied-tool',
				'modified LDevice: ied-tool',
				'removed ExtRef: system-tool',
				'removed LN: ied-tool',
				'removed LNode: system-tool',
			],
		},
		'an entry added to a data set another IED subscribes to, an ICD → system-tool, used-by-another-ied':
			{
				// SUB1 subscribes to PTRC1 through the position GOOSE; the revision adds an entry to its data set
				sourceXml: thirdRevision,
				targetXml: projectNorthSub1OnGoose,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added FCDA: system-tool ! used-by-another-ied',
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
					'removed ExtRef: system-tool ! data-flow',
					'removed LN: ied-tool ! referenced-data',
					'target-only FCDA: system-tool ! referenced-data,used-by-another-ied',
					'target-only FCDA: system-tool ! used-by-another-ied',
				],
			},
		'an input whose description alone changes, an ICD → ied-tool, no flag': {
			// the first revision describes the busbar disconnector input otherwise, and names no service as the project's input
			sourceXml: describingInput,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: ['modified ExtRef: ied-tool', 'modified IED: ied-tool'],
		},
		'an input whose description and service change, an ICD → both owners, data-flow': {
			// the revision gives the input another service; its description changes with it
			sourceXml: describingInputOnRevision,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: [
				'added LN: ied-tool',
				'modified ExtRef: ied-tool+system-tool ! data-flow',
				'modified IED: ied-tool',
				'removed LN: ied-tool ! referenced-data',
			],
		},
		'a control block changed whose data set another IED subscribes to, an ICD → system-tool, used-by-another-ied':
			{
				// the revision renumbers the application of PositionGoose, whose data set SUB1 subscribes to
				sourceXml: renumberingGoose,
				targetXml: projectNorthSub1OnGoose,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified GSEControl: system-tool ! used-by-another-ied',
					'modified IED: ied-tool',
					'removed ExtRef: system-tool ! data-flow',
					'removed LN: ied-tool ! referenced-data',
					'target-only FCDA: system-tool ! used-by-another-ied',
				],
			},
		'a control block changed that registers another IED as its client, an ICD → system-tool, used-by-another-ied':
			{
				// SUB1 subscribes to nothing; PositionGoose names it in an IEDName
				sourceXml: renumberingGoose,
				targetXml: projectNorthRegisteringSub1,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added Inputs: ied-tool+system-tool ! data-flow',
					'added LN: ied-tool',
					'modified GSEControl: system-tool ! used-by-another-ied',
					'modified IED: ied-tool',
					'removed LN: ied-tool ! referenced-data',
					'target-only FCDA: system-tool ! used-by-another-ied',
					'target-only IEDName: system-tool ! data-flow',
				],
			},
		'a control block changed that no other IED uses, an ICD → ied-tool, no flag': {
			// the same revision, the project without SUB1
			sourceXml: renumberingGoose,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: [
				'added LN: ied-tool',
				'modified ExtRef: system-tool ! data-flow',
				'modified GSEControl: ied-tool',
				'modified IED: ied-tool',
				'removed LN: ied-tool ! referenced-data',
			],
		},
		'the same entry added where no other IED subscribes, an ICD → ied-tool, no flag': {
			// the same revision, the project without a subscriber
			sourceXml: thirdRevision,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: [
				'added FCDA: ied-tool',
				'added LN: ied-tool',
				'modified ExtRef: system-tool ! data-flow',
				'modified IED: ied-tool',
				'removed LN: ied-tool ! referenced-data',
				'target-only FCDA: ied-tool',
			],
		},
		'an entry added to two data sets of one name, only one subscribed to, an ICD → system-tool, used-by-another-ied there, ied-tool on the other device':
			{
				// SUB1 subscribes to Positions of CTRL; the revision adds an entry to Positions of CTRL and to Positions of PROT
				sourceXml: thirdRevisionWithPositionsOnBothDevices,
				targetXml: projectNorthPositionsOnBothDevices,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added FCDA: ied-tool',
					'added FCDA: system-tool ! used-by-another-ied',
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
					'removed ExtRef: system-tool ! data-flow',
					'removed LN: ied-tool ! referenced-data',
					'target-only FCDA: system-tool ! referenced-data,used-by-another-ied',
					'target-only FCDA: system-tool ! used-by-another-ied',
				],
			},
		'control blocks without a data set, one registering another IED, an ICD → the one registering system-tool, used-by-another-ied; the other ied-tool':
			{
				// RegGoose names SUB1 and AuxGoose names nobody, neither sends a data set; both change, with PositionGoose
				sourceXml: renumberingGooseWithBlocksWithoutDataSet,
				targetXml: projectNorthBlocksWithoutDataSet,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added Inputs: ied-tool+system-tool ! data-flow',
					'added LN: ied-tool',
					'modified GSEControl: ied-tool',
					'modified GSEControl: system-tool ! used-by-another-ied',
					'modified IED: ied-tool',
					'removed LN: ied-tool ! referenced-data',
					'target-only FCDA: system-tool ! used-by-another-ied',
					'target-only IEDName: system-tool ! data-flow',
					'target-only IEDName: system-tool ! data-flow',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<OwnershipCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await updateReport({ project, target, testCase })
		expect(listGroups({ report })).toEqual(sorted(testCase.expected))
	}

	runSclTestCases.withoutExport({ testCases, act })
})
