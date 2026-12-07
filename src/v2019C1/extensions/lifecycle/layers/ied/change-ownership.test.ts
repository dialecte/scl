import describingInput from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-describing-the-disconnector-input.xml?raw'
import describingInputOnRevision from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-describing-the-disconnector-input.xml?raw'
import renamingCtrl from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renaming-ctrl-to-ctl.xml?raw'
import revisedWithServices from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-with-services.xml?raw'
import withoutDisconnectorInput from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-without-the-disconnector-input.xml?raw'
import projectNorthWithSub1 from '../../integration/ied/fixtures/project-north-with-bcu1-and-sub1-subscribing-to-it.xml?raw'
import projectNorth from '../../integration/ied/fixtures/project-north-with-bcu1-placed-from-the-template-first-revision.xml?raw'
import icdVersion2Allowing3 from '../../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import projectWestReadingOwnLgos from '../../update/transaction/fixtures/project-west-with-bay1-p1-reading-its-own-lgos2.xml?raw'
import { assertOwnership } from './change-ownership.test-helpers'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { OwnershipCase } from './change-ownership.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// Each changed node of an IED update report, and each group, says which tool owns it and what of the IED tool's limits
// it touches; the flags are told only when the source is a file of an IED tool.
describe('query.lifecycle.report - who owns the changes of an IED update', () => {
	const testCases: SclTest.TestCases<OwnershipCase> = {
		'a value changed and a logical node dropped that only its own IED reads, an ICD → the value and the logical node ied-tool, no flag':
			{
				// BAY1_P1's version 2 drops PTRC1, which only its own LGOS2 reads, and changes a value; its IED declares the
				// SupSubscription that admits the project's LGOS2
				sourceXml: icdVersion2Allowing3,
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
				expectedNodes: [
					'added DAI: ied-tool',
					'added DOI: ied-tool',
					'added LN: ied-tool',
					'added LN: ied-tool',
					'added LN: ied-tool',
					'added SupSubscription: ied-tool',
					'added Val: ied-tool',
					'modified IED: ied-tool',
					'modified Val: ied-tool',
					'removed LN: ied-tool',
					'target-only DAI: ied-tool',
					'target-only DOI: ied-tool',
					'target-only LN: ied-tool',
					'target-only Val: ied-tool',
				],
			},
		'an input rebound, one dropped and the logical node SUB1 names dropped, an ICD → the inputs system-tool, data-flow; the dropped logical node ied-tool, referenced-data; the added one ied-tool':
			{
				// the revision rebinds an input by its service and drops PTRC, which an input of SUB1 names
				sourceXml: revisedWithServices,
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
				expectedNodes: [
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'modified IED: ied-tool',
					'removed LN: ied-tool ! referenced-data',
				],
			},
		'a logical node dropped that another IED subscribes to, the file an ISD → ied-tool, no flag, the removed input system-tool':
			{
				// the same revision and project, the file an ISD: the owners are told, the limits are not
				sourceXml: revisedWithServices,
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
				expectedNodes: [
					'added LN: ied-tool',
					'added LNode: system-tool',
					'added LNodeSpecNaming: system-tool',
					'modified ExtRef: system-tool',
					'modified IED: ied-tool',
					'removed LN: ied-tool',
					'removed LNode: system-tool',
					'removed LNodeSpecNaming: system-tool',
				],
			},
		'a logical node dropped that an LNode of the substation section is bound to, an ICD → ied-tool, referenced-data':
			{
				// PTRC is dropped, an LNode of LineProtection is bound to it, no other IED reads it
				sourceXml: revisedWithServices,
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
				expectedNodes: [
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
			expectedNodes: [
				'added LN: ied-tool',
				'modified ExtRef: system-tool ! data-flow',
				'modified IED: ied-tool',
				'modified LDevice: ied-tool ! name',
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
			expectedNodes: [
				'added LN: ied-tool',
				'added LNode: system-tool',
				'added LNodeSpecNaming: system-tool',
				'modified ExtRef: system-tool',
				'modified IED: ied-tool',
				'modified LDevice: ied-tool',
				'removed LN: ied-tool',
				'removed LNode: system-tool',
				'removed LNodeSpecNaming: system-tool',
			],
		},
		'an input dropped that holds an internal address and no binding, an ICD → ied-tool, no flag': {
			// the revision drops the busbar disconnector input, whose project's twin names an internal address and no source
			sourceXml: withoutDisconnectorInput,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: [
				'added LN: ied-tool',
				'modified IED: ied-tool',
				'removed LN: ied-tool ! referenced-data',
				'target-only Inputs: ied-tool',
			],
			expectedNodes: [
				'added LN: ied-tool',
				'modified IED: ied-tool',
				'removed LN: ied-tool ! referenced-data',
				'target-only ExtRef: ied-tool',
				'target-only Inputs: ied-tool',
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
			expectedNodes: ['modified ExtRef: ied-tool', 'modified IED: ied-tool'],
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
			expectedNodes: [
				'added LN: ied-tool',
				'modified ExtRef: ied-tool+system-tool ! data-flow',
				'modified IED: ied-tool',
				'removed LN: ied-tool ! referenced-data',
			],
		},
	}

	async function act(params: SclTest.ActParams<OwnershipCase>): Promise<void> {
		await assertOwnership(params)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
