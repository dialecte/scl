import { describeSharedLandings } from './bay-copy-helpers'
import { B1, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, ref, reportCopy } from './copy-helpers'
import sharedXml from './fixtures/a-bay-holding-shared-elements.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-holding-shared-elements.xml: VL1 holds CATV (naming F1), RV (allocating F1) and V9 (applying to F1); B1 holds the
// vendor type DS-1, its own CB and RB (naming F2) and F1, F2. VL2 holds nothing.

const COPY = '//default:Bay[@name="B1_1"]'
const TO_VL2: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl2') }

// What the Bay holds is copied with it; what a level above it holds is reused: the copied Functions join the role and the
// category of the VoltageLevel, the variable applying to them is copied once.
describe('bay copy - the shared elements of the Bay and of its level', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// the vendor type is copied as it is
		'B1 beside itself → the type DS-1 copied as it is, the original untouched': {
			sourceXml: sharedXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${COPY}/default:Private/v2019C1:BayType[text()="DS-1"]`,
				'//default:Bay[@name="B1"]/default:Private/v2019C1:BayType[text()="DS-1"]',
			],
		},
		// CB and RB sit in the Bay
		'B1 beside itself → CB and RB copied with the Bay, naming the copy of F2': {
			sourceXml: sharedXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${COPY}/default:Private/v2019C1:FunctionCategory[@name="CB"][not(@uuid="cb")]/v2019C1:FunctionCatRef[@function="S1/VL1/B1_1/F2"]`,
				`${COPY}/default:Private/v2019C1:AllocationRole[@name="RB"][not(@uuid="rb")]/v2019C1:FunctionRef[@function="S1/VL1/B1_1/F2"]`,
			],
		},
		// CATV and RV sit on the VoltageLevel the copy stays in
		'B1 beside itself → the copy of F1 keeps its category CATV and joins the role RV, no second one':
			{
				sourceXml: sharedXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					'//default:VoltageLevel[@name="VL1"]/default:Private/v2019C1:FunctionCategory[@uuid="catv"]/v2019C1:FunctionCatRef[@function="S1/VL1/B1_1/F1"]',
					'//default:VoltageLevel[@name="VL1"]/default:Private/v2019C1:AllocationRole[@uuid="rv"]/v2019C1:FunctionRef[@function="S1/VL1/B1_1/F1"]',
					'//default:VoltageLevel[@name="VL1"]/default:Private/v2019C1:AllocationRole[@uuid="rv"]/v2019C1:FunctionRef[@functionUuid="f1"]',
				],
				unexpectedQueries: [
					'(//v2019C1:AllocationRole[@name="RV"])[2]',
					'(//v2019C1:FunctionCategory[@name="CATV"])[2]',
				],
			},
		// V9 applies to F1 from outside the Bay
		'B1 beside itself → one variable applying to the copy of F1, V9 untouched': {
			sourceXml: sharedXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`//v2019C1:Variable[v2019C1:VariableApplyTo[@elementUuid = ${COPY}/default:Function[@name="F1"]/@uuid]]`,
				'//v2019C1:Variable[@uuid="v9"]/v2019C1:VariableApplyTo[@elementUuid="f1"]',
			],
			unexpectedQueries: [
				`(//v2019C1:Variable[v2019C1:VariableApplyTo[@elementUuid = ${COPY}/default:Function[@name="F1"]/@uuid]])[2]`,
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

// The category and the role of the VoltageLevel are reused when the copy stays in it: their rows are locked on them; under
// another VoltageLevel the same rows are a choice, pre-selected on them.
describe('bay copy - the shared rows of the report', () => {
	type RowsCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase; rows: string[] }

	const testCases: SclTest.TestCases<RowsCase> = {
		// CATV, RV and V9 of VL1 naming F1 of B1; the type DS-1, CB and RB in B1
		'B1 beside itself → CATV and RV locked on themselves': {
			sourceXml: sharedXml,
			copy: B1_IN_VL1,
			rows: ['AllocationRole rv → rv locked', 'FunctionCategory catv → catv locked'],
		},
		// CATV, RV and V9 of VL1 naming F1 of B1; the type DS-1, CB and RB in B1
		'B1 to VL2 → CATV and RV open, pre-selected on themselves': {
			sourceXml: sharedXml,
			copy: TO_VL2,
			rows: ['AllocationRole rv → rv open', 'FunctionCategory catv → catv open'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RowsCase>): Promise<void> {
		const rows = reportCopy({ document: source, copy: testCase.copy }).then(describeSharedLandings)
		await expect(rows).resolves.toEqual(testCase.rows)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
