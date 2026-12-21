import { B1, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, ref } from './copy-helpers'
import outsideXml from './fixtures/a-bay-composing-a-function-outside.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-composing-a-function-outside.xml: VL1 holds the function A3_Fn; B1 holds the application A3_App composing it (outside
// the Bay) and its own standalone A3_Fn. VL2 holds no function, VL3 holds an A3_Fn.

const TO_VL2: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl2') }
const TO_VL3: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl3') }
const APPLICATION = '/default:Private/v2019C1:Application[@name="A3_App"]'

// The function an Application composes from outside the Bay is copied too, and lands on the level the copy is pasted under (or the
// same-named level under it), never under the copied Bay, and named where it lands.
describe('bay copy - the function composed from outside the Bay', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// VL2 holds none: the outside function lands on VL2 as A3_Fn, the Bay keeps its one standalone A3_Fn
		'B1 to VL2 → the outside A3_Fn on VL2, the copied Bay holding its own A3_Fn alone, the copy of A3_App naming S1/VL2/A3_Fn':
			{
				sourceXml: outsideXml,
				copy: TO_VL2,
				expectedQueries: [
					'//default:VoltageLevel[@name="VL2"]/default:Function[@name="A3_Fn"]',
					'//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"][count(default:Function[@name="A3_Fn"])=1]',
					`//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]${APPLICATION}//v2019C1:FunctionRef[@function="S1/VL2/A3_Fn"][@functionUuid = //default:VoltageLevel[@name="VL2"]/default:Function[@name="A3_Fn"]/@uuid]`,
				],
				unexpectedQueries: [
					'//default:VoltageLevel[@name="VL2"]/default:Bay/default:Function[@name="A3_Fn_1"]',
				],
			},
		// VL1 holds A3_Fn: the outside copy is numbered A3_Fn_1 on VL1, the Bay copy keeps its own A3_Fn
		'B1 beside itself → the outside copy A3_Fn_1 on VL1, B1_1 holding its own A3_Fn alone, the copy of A3_App naming S1/VL1/A3_Fn_1':
			{
				sourceXml: outsideXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					'//default:VoltageLevel[@name="VL1"]/default:Function[@name="A3_Fn_1"]',
					'//default:Bay[@name="B1_1"][count(default:Function)=1]/default:Function[@name="A3_Fn"]',
					`//default:Bay[@name="B1_1"]${APPLICATION}//v2019C1:FunctionRef[@function="S1/VL1/A3_Fn_1"]`,
				],
				unexpectedQueries: ['//default:Bay/default:Function[@name="A3_Fn_1"]'],
			},
		// VL3 holds an A3_Fn: the outside copy is numbered where it lands
		'B1 to VL3 → the outside copy A3_Fn_1 on VL3 beside its A3_Fn, the copied Bay holding its own A3_Fn alone':
			{
				sourceXml: outsideXml,
				copy: TO_VL3,
				expectedQueries: [
					'//default:VoltageLevel[@name="VL3"]/default:Function[@name="A3_Fn_1"]',
					'//default:VoltageLevel[@name="VL3"]/default:Bay[@name="B1"][count(default:Function[@name="A3_Fn"])=1]',
					`//default:VoltageLevel[@name="VL3"]/default:Bay[@name="B1"]${APPLICATION}//v2019C1:FunctionRef[@function="S1/VL3/A3_Fn_1"]`,
				],
				unexpectedQueries: [
					'//default:VoltageLevel[@name="VL3"]/default:Bay/default:Function[@name="A3_Fn_1"]',
				],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		// the report is read, then applied and committed: the commit checks the document, a Bay holding two A3_Fn refuses
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
