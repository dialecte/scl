import renumberingGooseWithBlocksWithoutDataSet from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renumbering-the-goose-application-and-a-control-block-without-a-data-set.xml?raw'
import renumberingGoose from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renumbering-the-goose-application.xml?raw'
import thirdRevision from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-sending-lphd.xml?raw'
import thirdRevisionWithPositionsOnBothDevices from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-with-a-data-set-named-positions-on-both-devices.xml?raw'
import projectNorth from '../../integration/ied/fixtures/project-north-with-bcu1-placed-from-the-template-first-revision.xml?raw'
import projectNorthPositionsOnBothDevices from '../../integration/ied/fixtures/project-north-with-sub1-subscribed-to-ptrc-through-position-goose-and-a-data-set-named-positions-on-the-protection-device.xml?raw'
import projectNorthSub1OnGoose from '../../integration/ied/fixtures/project-north-with-sub1-subscribed-to-ptrc-through-position-goose.xml?raw'
import projectNorthBlocksWithoutDataSet from '../../integration/ied/fixtures/project-north-with-the-goose-control-registering-sub1-and-a-second-one-without-a-data-set.xml?raw'
import projectNorthRegisteringSub1 from '../../integration/ied/fixtures/project-north-with-the-goose-control-registering-sub1.xml?raw'
import { assertOwnership } from './change-ownership.test-helpers'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { OwnershipCase } from './change-ownership.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// A data set or a control block another IED subscribes to or is a client of is the system tool's, and one it is not is the
// IED tool's; a data set is told by its name within its own logical node.
describe('query.lifecycle.report - who owns the changes of a data set and a control block of an IED update', () => {
	const testCases: SclTest.TestCases<OwnershipCase> = {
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
				expectedNodes: [
					'added FCDA: system-tool ! used-by-another-ied',
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
					'removed LN: ied-tool ! referenced-data',
					'target-only FCDA: system-tool ! referenced-data,used-by-another-ied',
					'target-only FCDA: system-tool ! used-by-another-ied',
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
				expectedNodes: [
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified GSEControl: system-tool ! used-by-another-ied',
					'modified IED: ied-tool',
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
				expectedNodes: [
					'added ExtRef: ied-tool+system-tool ! data-flow',
					'added Inputs: ied-tool',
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
			expectedNodes: [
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
			expectedNodes: [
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
				expectedNodes: [
					'added FCDA: ied-tool',
					'added FCDA: system-tool ! used-by-another-ied',
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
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
				expectedNodes: [
					'added ExtRef: ied-tool+system-tool ! data-flow',
					'added Inputs: ied-tool',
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

	async function act(params: SclTest.ActParams<OwnershipCase>): Promise<void> {
		await assertOwnership(params)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
