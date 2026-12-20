import { B1, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, copyTarget, keyOf, ref, reportCopy } from './copy-helpers'
import applicationsXml from './fixtures/a-bay-holding-applications.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-holding-applications.xml: VL1 holds H1; B1 holds A1 (composing F1, F5, H1 and H2 of B2), A2 (F2, F3) and F1 to F5;
// B2 holds A9 (composing F4 and F5 of B1) and H2. VL2 holds the empty bay B5.

const TO_VL2: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl2') }
const COPY = '//default:Bay[@name="B1_1"]'
const COPY_IN_VL2 = '//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]'
const APPLICATION = '/default:Private/v2019C1:Application'

// The Applications under the Bay go with it, composing copies of the Functions: those in the Bay land in the copied Bay,
// those outside land where the application copy puts them, the originals composed as before.
describe('bay copy - the Applications and Functions of the Bay', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase; resolution?: Resolution }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// A2 composes F2 and F3, both in B1: no row waits on the consumer
		'B1 beside itself → A2 and its functions in B1_1, report then apply, the application naming the copies':
			{
				sourceXml: applicationsXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${COPY}${APPLICATION}[@name="A2"][not(@uuid="a2")]//v2019C1:FunctionRef[@function="S1/VL1/B1_1/F2"][@functionUuid = ${COPY}/default:Function[@name="F2"]/@uuid]`,
					`${COPY}${APPLICATION}[@name="A2"]//v2019C1:FunctionRef[@function="S1/VL1/B1_1/F3"]`,
					'//default:Bay[@name="B1"]/default:Private/v2019C1:Application[@uuid="a2"]//v2019C1:FunctionRef[@functionUuid="f2"]',
				],
				unexpectedQueries: ['//default:Function[@name="F2_1"]', '//default:Function[@name="F3_1"]'],
			},
		// A1 composes F1 and F5 of B1, H1 of VL1 and H2 of B2
		'B1 beside itself → A1 in B1_1 composing the copies of F1 and F5, the copy of H1 and the copy of H2':
			{
				sourceXml: applicationsXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${COPY}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@function="S1/VL1/B1_1/F1"]`,
					`${COPY}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@function="S1/VL1/B1_1/F5"]`,
					`${COPY}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@function="S1/VL1/H1_1"][@functionUuid = //default:VoltageLevel[@name="VL1"]/default:Function[@name="H1_1"]/@uuid]`,
					`${COPY}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@functionUuid = //default:Function[@name="H2_1"]/@uuid]`,
					'//default:Bay[@name="B1"]/default:Private/v2019C1:Application[@uuid="a1"]//v2019C1:FunctionRef[@functionUuid="h1"]',
				],
				unexpectedQueries: [
					`${COPY}/default:Function[@name="H1"]`,
					`${COPY}/default:Function[@name="H1_1"]`,
				],
			},
		// F4 is composed by A9 of B2 only
		'B1 beside itself → F4 copied in B1_1 composed by nothing: A9 still names the original, no A9 copy':
			{
				sourceXml: applicationsXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${COPY}/default:Function[@name="F4"][not(@uuid="f4")]`,
					'//default:Bay[@name="B2"]/default:Private/v2019C1:Application[@uuid="a9"]//v2019C1:FunctionRef[@functionUuid="f4"]',
				],
				unexpectedQueries: [
					'//v2019C1:Application[@name="A9_1"]',
					`//v2019C1:FunctionRef[@functionUuid = ${COPY}/default:Function[@name="F4"]/@uuid]`,
				],
			},
		// F5 is composed by A1 of B1 and by A9 of B2
		'B1 beside itself → F5 copied composed by the copy of A1 only; A9 keeps naming the original': {
			sourceXml: applicationsXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${COPY}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@functionUuid = ${COPY}/default:Function[@name="F5"]/@uuid]`,
				'//default:Bay[@name="B2"]/default:Private/v2019C1:Application[@uuid="a9"]//v2019C1:FunctionRef[@functionUuid="f5"]',
			],
			unexpectedQueries: [
				`//v2019C1:Application[@uuid="a9"]//v2019C1:FunctionRef[@functionUuid = ${COPY}/default:Function[@name="F5"]/@uuid]`,
			],
		},
		// under VL2: H1 is no function of B1, it follows the application to the VoltageLevel
		'B1 to VL2 → A1 composing the copy of H1 landed on VL2 and the copy of H2 landed under VL2': {
			sourceXml: applicationsXml,
			copy: TO_VL2,
			expectedQueries: [
				`${COPY_IN_VL2}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@functionUuid = //default:VoltageLevel[@name="VL2"]/default:Function[@name="H1"]/@uuid]`,
				`${COPY_IN_VL2}${APPLICATION}[@name="A1"]//v2019C1:FunctionRef[@functionUuid = //default:VoltageLevel[@name="VL2"]//default:Function[@name="H2"]/@uuid]`,
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({ document: source, copy: testCase.copy, resolution: testCase.resolution }),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Whether each level row of the report offers a creation, by the level it places. */
function describeLevelCreation(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'level')
		.map((mapping) => `${mapping.tagName} ${mapping.id} canCreate=${mapping.canCreate}`)
		.sort()
}

// The rows of the levels the outside Functions sit on are the consumer's to choose where they land; the copy creates no
// level and takes only a level at or below the VoltageLevel it is pasted under.
describe('bay copy - the level rows of the outside Functions', () => {
	type RowsCase = SclTest.BaseXmlTestCase & {
		copy: SsdCopyCase
		resolution?: Resolution
		expected: string | { key: string; meta?: object }
	}

	const testCases: SclTest.TestCases<RowsCase> = {
		// no row names the copied Bay: only the levels H1 and H2 sit on
		'B1 to VL2 → level rows for VL1 and B2 only, none offering a creation': {
			sourceXml: applicationsXml,
			copy: TO_VL2,
			expected: 'Bay b2 canCreate=false, VoltageLevel vl1 canCreate=false',
		},
		// a creation decided for a level row
		'B1 to VL2, a level created for the VL1 row → OPTION_NOT_AVAILABLE, a copy creates no level': {
			sourceXml: applicationsXml,
			copy: TO_VL2,
			resolution: { mappings: new Map([['vl1', { create: {} }]]) },
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'decisionMappings', value: 'create', reason: 'copy-not-offered' },
			},
		},
		// B2 is under VL1, the anchor is VL2
		'B1 to VL2, the B2 of VL1 picked for the VL1 row → MAPPING_CHOICE_NOT_A_CANDIDATE': {
			sourceXml: applicationsXml,
			copy: TO_VL2,
			resolution: { mappings: new Map([['vl1', { existing: ref('Bay', 'b2') }]]) },
			expected: { key: 'MAPPING_CHOICE_NOT_A_CANDIDATE' },
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RowsCase>): Promise<void> {
		const answered = reportCopy({
			document: source,
			copy: testCase.copy,
			resolution: testCase.resolution,
		}).then(
			(report) => describeLevelCreation(report).join(', '),
			(error: unknown) => ({ key: keyOf(error), meta: toDialecteError(error)?.meta }),
		)
		const expected = testCase.expected
		if (typeof expected === 'string') await expect(answered).resolves.toBe(expected)
		else await expect(answered).resolves.toMatchObject(expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply refuses a creation as the report does, even for a report made without it.
describe('bay copy - a level created at the apply, refused', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the report is made with no decision for the VL1 row, the apply is given a creation for it
		'B1 to VL2, the VL1 row created at the apply → OPTION_NOT_AVAILABLE, a copy creates no level': {
			sourceXml: applicationsXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const target = copyTarget({ sourceQuery: source.query, copy: TO_VL2 })
		const report = await source.query.lifecycle.report(target)
		const applied = source
			.transaction(async function applyTheCopy(tx) {
				await tx.lifecycle.apply({
					...target,
					report,
					resolution: { mappings: new Map([['vl1', { create: {} }]]) },
				})
			})
			.then(
				() => 'applied',
				(error: unknown) => ({ key: keyOf(error), meta: toDialecteError(error)?.meta }),
			)
		await expect(applied).resolves.toMatchObject({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'decisionMappings', value: 'create', reason: 'copy-not-offered' },
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The consumer's choice of a level for an outside Function moves that Function only: the copied Bay stays under the
// VoltageLevel it is pasted under.
describe('bay copy - a level chosen for an outside Function', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// B5 sits under VL2, the anchor, and is a Bay like B2
		'B1 to VL2, the B5 of VL2 picked for the B2 row → H2 copied under B5, the copied B1 under VL2':
			{
				sourceXml: applicationsXml,
				expectedQueries: [
					COPY_IN_VL2,
					'//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B5"]/default:Function[@name="H2"]',
				],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		const applied = applyCopy({
			document: source,
			copy: TO_VL2,
			resolution: { mappings: new Map([['b2', { existing: ref('Bay', 'b5') }]]) },
		})
		await expect(applied).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
