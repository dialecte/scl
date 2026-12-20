import { describePlacedGroups } from './bay-copy-helpers'
import { B1, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, ref, reportCopy } from './copy-helpers'
import busbarXml from './fixtures/a-bay-linked-to-a-busbar.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-linked-to-a-busbar.xml: S1/VL1/B0 holds the node W1 (n9) and QW whose terminal t-back names L1 of B1; B1 holds L1
// (n1), QA1 (t1 on L1, t2 on W1), QE1 (t-ground on the grounded node), TR1 (winding TW1: t-tw and np on W1). S1/VL2 holds nothing.

const TO_VL2: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl2') }
const COPY_IN_VL2 = '//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]'

// A Bay pasted under another VoltageLevel keeps its name where it is free; what it holds is pathed from where it lands.
describe('bay copy - into another VoltageLevel', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// VL2 holds no Bay: B1 keeps its name
		'B1 to VL2 → B1 under VL2, its node L1 pathed S1/VL2/B1/L1': {
			sourceXml: busbarXml,
			copy: TO_VL2,
			expectedQueries: [
				`${COPY_IN_VL2}/default:ConnectivityNode[@name="L1"][@pathName="S1/VL2/B1/L1"][not(@uuid="n1")]`,
			],
			unexpectedQueries: ['//default:Bay[@name="B1_1"]'],
		},
		// QA1's t1 names L1 of B1: the copy names L1 of the copy, under VL2
		'B1 to VL2 → t1 of the copy names the copy of L1, by path, by VoltageLevel name and by uuid': {
			sourceXml: busbarXml,
			copy: TO_VL2,
			expectedQueries: [
				`${COPY_IN_VL2}//default:Terminal[@connectivityNode="S1/VL2/B1/L1"][@voltageLevelName="VL2"][@bayName="B1"][@cNodeName="L1"][@cNodeUuid = ${COPY_IN_VL2}/default:ConnectivityNode[@name="L1"]/@uuid]`,
			],
		},
		// QE1's terminal names the predefined grounded node of B1
		'B1 to VL2 → the terminal of QE1 on the grounded node names the grounded node of the copy': {
			sourceXml: busbarXml,
			copy: TO_VL2,
			expectedQueries: [
				`${COPY_IN_VL2}/default:ConductingEquipment[@name="QE1"]/default:Terminal[@connectivityNode="S1/VL2/B1/grounded"][@voltageLevelName="VL2"][@bayName="B1"][@cNodeName="grounded"]`,
			],
			unexpectedQueries: [
				'//default:Terminal[@connectivityNode="S1/VL1/B1/grounded"][@voltageLevelName="VL2"]',
			],
		},
		// under another Substation's VoltageLevel
		'B1 to VL3 of S2 → the grounded node and L1 pathed under S2/VL3/B1': {
			sourceXml: busbarXml,
			copy: { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl3') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL3"]/default:Bay[@name="B1"]/default:ConnectivityNode[@name="L1"][@pathName="S2/VL3/B1/L1"]',
				'//default:VoltageLevel[@name="VL3"]/default:Bay[@name="B1"]//default:Terminal[@connectivityNode="S2/VL3/B1/grounded"][@substationName="S2"]',
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// B0 is linked to B1 by a terminal naming L1: it is outside the copy, an outside reference, never one more Bay to copy.
describe('bay copy - a Bay linked to another Bay', () => {
	type LinkedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<LinkedCase> = {
		// B1's t2 names W1 of B0 and B0's t-back names L1 of B1
		'B1 beside itself → one Bay copied: B0 is neither copied nor changed, its terminal still names L1 of B1':
			{
				sourceXml: busbarXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					'//default:Bay[@name="B1_1"]',
					'//default:Bay[@name="B0"]//default:Terminal[@cNodeUuid="n1"][@connectivityNode="S1/VL1/B1/L1"]',
				],
				unexpectedQueries: ['//default:Bay[@name="B0_1"]', '(//default:Bay[@name="B0"])[2]'],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<LinkedCase>): Promise<SclTest.ActResult> {
		const reported = reportCopy({ document: source, copy: testCase.copy }).then(
			describePlacedGroups,
		)
		await expect(reported).resolves.toEqual(['added Bay'])
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
