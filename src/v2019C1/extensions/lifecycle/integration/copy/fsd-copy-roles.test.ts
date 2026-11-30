import { applyCopy, ref, reportCopy } from './copy-helpers'
import rolesXml from './fixtures/a-function-in-roles.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-in-roles.xml: S1/VL1/B1 holds C1 (c1, naming F1 and F3), R (r, allocating F1 and F3), R2 (r2, allocating
// SF1 of F1), F1 (f1, holding SF1) and F3 (f3); S1/VL1/B2 holds its own C1 (c2) and R (r-b2), each naming F4 (f4).

const F1 = ref('Function', 'f1')
const F3 = ref('Function', 'f3')
const B1 = ref('Bay', 'b1')
const B2 = ref('Bay', 'b2')

const F1_TO_B2: CopyCase = { verb: 'fsd', ref: F1, anchor: B2 }
const F1_BESIDE_ITSELF: CopyCase = { verb: 'fsd', ref: F1, anchor: B1 }
const F3_TO_B2: CopyCase = { verb: 'fsd', ref: F3, anchor: B2 }

/** The copy of F1 under B2. */
const COPY_IN_B2 = '//default:Bay[@name="B2"]/default:Function[@name="F1"]'
const ROLE_R = '//v2019C1:AllocationRole[@uuid="r"]'
const ROLE_R2 = '//v2019C1:AllocationRole[@uuid="r2"]'
const ROLE_R_OF_B2 = '//v2019C1:AllocationRole[@uuid="r-b2"]'

/** The consumer maps a shared element of the copy onto another element of the document. */
function mapOnto(params: { sourceId: string; existing: ReturnType<typeof ref> }): Resolution {
	const { sourceId, existing } = params
	return { mappings: new Map([[sourceId, { existing }]]) }
}

// A copied Function joins every allocation role holding it or one of its subfunctions: one reference naming the copy
// added to each, no second role, what the role allocated before kept.
describe('fsd copy - the roles the copy joins', () => {
	type JoinedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; resolution?: Resolution }

	const testCases: SclTest.TestCases<JoinedCase> = {
		// R allocates F1 (r-f1) and F3 (r-f3)
		'F1 to B2 → R allocates the copy too: one reference added naming it, F1 and F3 still allocated, no role created':
			{
				sourceXml: rolesXml,
				copy: F1_TO_B2,
				expectedQueries: [
					`${ROLE_R}/v2019C1:FunctionRef[@function="S1/VL1/B2/F1"][@functionUuid = ${COPY_IN_B2}/@uuid]`,
					`${ROLE_R}/v2019C1:FunctionRef[@function="S1/VL1/B1/F1"][@functionUuid="f1"]`,
					`${ROLE_R}/v2019C1:FunctionRef[@function="S1/VL1/B1/F3"][@functionUuid="f3"]`,
				],
				unexpectedQueries: [
					`${ROLE_R}/v2019C1:FunctionRef[4]`,
					'(//v2019C1:AllocationRole)[4]',
					`${ROLE_R_OF_B2}/v2019C1:FunctionRef[2]`,
				],
			},
		// R2 allocates SF1 of F1 (r2-sf1)
		'F1 to B2 → R2 allocates the copied SF1: one reference added naming it': {
			sourceXml: rolesXml,
			copy: F1_TO_B2,
			expectedQueries: [
				`${ROLE_R2}/v2019C1:FunctionRef[@function="S1/VL1/B2/F1/SF1"][@functionUuid = ${COPY_IN_B2}/default:SubFunction[@name="SF1"]/@uuid]`,
				`${ROLE_R2}/v2019C1:FunctionRef[@functionUuid="sf1"]`,
			],
			unexpectedQueries: [`${ROLE_R2}/v2019C1:FunctionRef[3]`],
		},
		// B1 holds F1: the copy is numbered F1_1
		'F1 beside itself in B1 → R allocates F1_1: one reference added naming it': {
			sourceXml: rolesXml,
			copy: F1_BESIDE_ITSELF,
			expectedQueries: [
				`${ROLE_R}/v2019C1:FunctionRef[@function="S1/VL1/B1/F1_1"][@functionUuid = //default:Bay[@name="B1"]/default:Function[@name="F1_1"]/@uuid]`,
			],
			unexpectedQueries: [`${ROLE_R}/v2019C1:FunctionRef[4]`],
		},
		// R allocates F3 (r-f3), C1 classifies it (c1-f3); R2 allocates nothing of F3
		'F3 to B2 → R and C1 each gain one reference naming the copy, R2 nothing': {
			sourceXml: rolesXml,
			copy: F3_TO_B2,
			expectedQueries: [
				`${ROLE_R}/v2019C1:FunctionRef[@function="S1/VL1/B2/F3"]`,
				'//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/F3"]',
			],
			unexpectedQueries: [
				`${ROLE_R}/v2019C1:FunctionRef[4]`,
				`${ROLE_R2}/v2019C1:FunctionRef[2]`,
				'//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[4]',
			],
		},
		// B2 lands outside B1, which holds R: the role is the consumer's to choose; it chose B2's R
		'F1 to B2, R mapped onto the R of B2 → the R of B2 allocates the copy, R unchanged': {
			sourceXml: rolesXml,
			copy: F1_TO_B2,
			resolution: mapOnto({ sourceId: 'r', existing: ref('AllocationRole', 'r-b2') }),
			expectedQueries: [
				`${ROLE_R_OF_B2}/v2019C1:FunctionRef[@function="S1/VL1/B2/F1"][@functionUuid = ${COPY_IN_B2}/@uuid]`,
			],
			unexpectedQueries: [`${ROLE_R}/v2019C1:FunctionRef[3]`],
		},
		// B2 lands outside B1, which holds C1: the category is the consumer's to choose; it chose B2's C1
		'F1 to B2, C1 mapped onto the C1 of B2 → the C1 of B2 classifies the copy, C1 unchanged': {
			sourceXml: rolesXml,
			copy: F1_TO_B2,
			resolution: mapOnto({ sourceId: 'c1', existing: ref('FunctionCategory', 'c2') }),
			expectedQueries: [
				'//v2019C1:FunctionCategory[@uuid="c2"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/F1"]',
			],
			unexpectedQueries: ['//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[3]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<JoinedCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({ document: source, copy: testCase.copy, resolution: testCase.resolution }),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report lists what the apply writes into the roles: each role a shared row, the reference it gains with the
// function's group; a reference the role keeps for another function is no reference left behind.
describe('fsd copy - the roles the copy joins, reported', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; expected: Reported }
	type Reported = { rows: string[]; added: string[]; notPlaced: string[] }

	const testCases: SclTest.TestCases<ReportedCase> = {
		// R allocates F1 (r-f1) and F3 (r-f3), R2 SF1 (r2-sf1), C1 classifies F1 (c1-f1) and F3 (c1-f3)
		'F1 to B2 → rows C1, R, R2; one reference added to each, nothing told left behind': {
			sourceXml: rolesXml,
			copy: F1_TO_B2,
			expected: {
				rows: ['AllocationRole r', 'AllocationRole r2', 'FunctionCategory c1'],
				added: ['FunctionCatRef c1-f1', 'FunctionRef r-f1', 'FunctionRef r2-sf1'],
				notPlaced: [],
			},
		},
		// R allocates F3 (r-f3) and F1, C1 classifies F3 (c1-f3) and F1; R2 allocates nothing of F3
		'F3 to B2 → rows C1, R; one reference added to each, nothing told left behind': {
			sourceXml: rolesXml,
			copy: F3_TO_B2,
			expected: {
				rows: ['AllocationRole r', 'FunctionCategory c1'],
				added: ['FunctionCatRef c1-f3', 'FunctionRef r-f3'],
				notPlaced: [],
			},
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: testCase.copy }).then(describeReport)
		await expect(reported).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The shared rows of the report, the references it lists added, and the references it tells were left behind. */
function describeReport(report: DiffReport): {
	rows: string[]
	added: string[]
	notPlaced: string[]
} {
	const rows = report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'shared')
		.map((mapping) => `${mapping.tagName} ${mapping.id}`)
		.sort()
	const added = report.instances
		.flatMap((instance) => instance.groups)
		.flatMap((group) => group.companions)
		.flatMap(listAdded)
		.filter((listed) => listed.startsWith('FunctionRef') || listed.startsWith('FunctionCatRef'))
		.sort()
	const notPlaced = (report.warnings ?? [])
		.flatMap((warning) =>
			warning.code === 'reference-not-placed' ? [String(warning.reference.id)] : [],
		)
		.sort()
	return { rows, added, notPlaced }
}

/** The added nodes below a companion, each as its tag and source element. */
function listAdded(node: DiffNode): string[] {
	const own = node.change === 'added' ? [`${node.tagName} ${node.sourceRef?.id}`] : []
	return [...own, ...node.children.flatMap(listAdded)]
}
