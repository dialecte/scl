import { B1, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, applyCopyFrom, ref, reportCopy } from './copy-helpers'
import outsideXml from './fixtures/a-bay-composing-a-function-outside.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-with-a-header-holding-nothing.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-composing-a-function-outside.xml: VL1 holds the function A3_Fn (a3o); B1 holds the application A3_App composing it
// (outside the Bay) and its own standalone A3_Fn. VL2 holds no function, VL3 holds an A3_Fn.
// another-ssd-with-a-header-holding-nothing.xml: S9/VL9 holding the empty bays B9 and B8.

const TO_VL3: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl3') }
const TO_VL9: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 't-vl9') }
const APPLICATION = '/default:Private/v2019C1:Application[@name="A3_App"]'

// The copy of the application names the copy of the outside function by its path and its uuid, where that copy landed; the
// source is left as it was.
describe('bay copy - the references to the function composed from outside the Bay', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// the outside copy is A3_Fn_1 on VL1
		'B1 beside itself → the copy of A3_App naming A3_Fn_1 of VL1 by its path and its uuid, the original naming a3o':
			{
				sourceXml: outsideXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`//default:Bay[@name="B1_1"]${APPLICATION}//v2019C1:FunctionRef[@function="S1/VL1/A3_Fn_1"][@functionUuid = //default:VoltageLevel[@name="VL1"]/default:Function[@name="A3_Fn_1"]/@uuid]`,
					`//default:Bay[@name="B1"]${APPLICATION}//v2019C1:FunctionRef[@function="S1/VL1/A3_Fn"][@functionUuid="a3o"]`,
					'//default:VoltageLevel[@name="VL1"][count(default:Function)=2]/default:Function[@uuid="a3o"][@name="A3_Fn"]',
				],
			},
		// VL3 holds an A3_Fn: the outside copy is A3_Fn_1 on VL3
		'B1 to VL3 → the copy of A3_App naming A3_Fn_1 of VL3 by its path and its uuid, the function of VL3 untouched':
			{
				sourceXml: outsideXml,
				copy: TO_VL3,
				expectedQueries: [
					`//default:VoltageLevel[@name="VL3"]/default:Bay[@name="B1"]${APPLICATION}//v2019C1:FunctionRef[@function="S1/VL3/A3_Fn_1"][@functionUuid = //default:VoltageLevel[@name="VL3"]/default:Function[@name="A3_Fn_1"]/@uuid]`,
					'//default:VoltageLevel[@name="VL3"]/default:Function[@uuid="a3t"][@name="A3_Fn"]',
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

// The same copy read from another document lands the function on the level the Bay is pasted under.
describe('bay copy from another document - the function composed from outside the Bay', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// VL9 holds none of it
		'B1 to VL9 of another document → A3_Fn on VL9, the copied Bay holding its own A3_Fn alone, the copy of A3_App naming S9/VL9/A3_Fn':
			{
				sourceXml: outsideXml,
				targetXml: holdingNothingXml,
				expectedQueries: [
					'//default:VoltageLevel[@name="VL9"]/default:Function[@name="A3_Fn"]',
					'//default:VoltageLevel[@name="VL9"]/default:Bay[@name="B1"][count(default:Function[@name="A3_Fn"])=1]',
					`//default:VoltageLevel[@name="VL9"]/default:Bay[@name="B1"]${APPLICATION}//v2019C1:FunctionRef[@function="S9/VL9/A3_Fn"][@functionUuid = //default:VoltageLevel[@name="VL9"]/default:Function[@name="A3_Fn"]/@uuid]`,
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(applyCopyFrom({ target, sourceQuery: source.query, copy: TO_VL9 })).resolves.toBe(
			'committed',
		)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report lists the outside function as a group of its own, named where it lands, with no level row to decide.
describe('bay copy - the report of the function composed from outside the Bay', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & {
		expected: { groups: string[]; keyTaken: string[]; mappings: number }
	}

	const testCases: SclTest.TestCases<ReportedCase> = {
		// VL1 holds A3_Fn: the outside copy is proposed A3_Fn_1
		'B1 beside itself → groups for the Bay and the outside Function, the Function proposed A3_Fn_1 on VL1, no level row':
			{
				sourceXml: outsideXml,
				expected: {
					groups: ['added Bay', 'added Function'],
					keyTaken: [
						'Bay uniqueChildNameInVoltageLevel name=B1 taken by Bay b1 → name=B1_1',
						'Function uniqueChildNameInVoltageLevel name=A3_Fn taken by Function a3o → name=A3_Fn_1',
					],
					mappings: 0,
				},
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
		const report = await reportCopy({ document: source, copy: B1_IN_VL1 })
		const groups = report.instances.flatMap((instance) => instance.groups)
		expect({
			groups: groups.map((group) => `${group.change} ${group.primary.tagName}`).sort(),
			keyTaken: groups
				.flatMap(function takenOf(group) {
					const taken = group.keyTaken
					if (!taken) return []
					return [
						`${group.primary.tagName} ${taken.constraint} ${describeValues(taken.values)} taken by ${taken.takenBy.tagName} ${taken.takenBy.id} → ${describeValues(taken.proposed)}`,
					]
				})
				.sort(),
			mappings: report.mappings.length,
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

function describeValues(values: Readonly<Record<string, string>>): string {
	return Object.entries(values)
		.map(([field, value]) => `${field}=${value}`)
		.join(' ')
}
