import { copyTarget, keyOf, ref, reportCopy } from './copy-helpers'
import rolesXml from './fixtures/a-function-in-roles.xml?raw'
import applicationsXml from './fixtures/applications-to-copy.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-in-roles.xml: S1/VL1/B1 holds C1 (c1), R (r), R2 (r2), F1 (f1, holding SF1) and F3; S1/VL1/B2 holds its
// own C1 (c2) and R (r-b2). applications-to-copy.xml: S1/VL1/B1 holds R (r), A1 (a1) referring to R and composing F1, F2.

const F1 = ref('Function', 'f1')
const A1 = ref('Application', 'a1')
const B1 = ref('Bay', 'b1')
const B2 = ref('Bay', 'b2')

/** The consumer maps C1 onto the C1 of B2. */
const C1_ONTO_C2: Resolution = {
	mappings: new Map([['c1', { existing: ref('FunctionCategory', 'c2') }]]),
}

// A copy landing inside the level holding a shared element it is classified by or allocated to reuses that element:
// its row is locked on it, one candidate. Landing outside, the row is a choice pre-selected on it.
describe('copy - the shared rows of a copy inside one document', () => {
	type RowsCase = SclTest.BaseXmlTestCase & { copy: CopyCase; rows: string[] }

	const testCases: SclTest.TestCases<RowsCase> = {
		// B1 holds C1, R and R2; the copy lands in B1
		'F1 beside itself in B1 → C1, R, R2 each locked on itself, one candidate': {
			sourceXml: rolesXml,
			copy: { verb: 'fsd', ref: F1, anchor: B1 },
			rows: [
				'AllocationRole r → r (lineage) locked [r]',
				'AllocationRole r2 → r2 (lineage) locked [r2]',
				'FunctionCategory c1 → c1 (lineage) locked [c1]',
			],
		},
		// B2 is outside B1; B2 holds its own C1 (c2)
		'F1 to B2 → C1 a choice pre-selected on itself, C1 of B2 offered': {
			sourceXml: rolesXml,
			copy: { verb: 'fsd', ref: F1, anchor: B2 },
			rows: ['FunctionCategory c1 → c1 (lineage) open [c1 c2]'],
		},
		// B1 holds R, A1 refers to it; the copy of A1 lands in B1
		'A1 beside itself in B1 → R locked on itself, one candidate': {
			sourceXml: applicationsXml,
			copy: { verb: 'asd', ref: A1, anchor: B1 },
			rows: ['AllocationRole r → r (lineage) locked [r]'],
		},
		// B2 is outside B1
		'A1 to B2 → R a choice pre-selected on itself': {
			sourceXml: applicationsXml,
			copy: { verb: 'asd', ref: A1, anchor: B2 },
			rows: ['AllocationRole r → r (lineage) open [r]'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RowsCase>): Promise<void> {
		const rows = reportCopy({ document: source, copy: testCase.copy }).then(describeSharedRows)
		await expect(rows).resolves.toEqual(expect.arrayContaining(testCase.rows))
	}

	runSclTestCases.withoutExport({ testCases, act })
})

const BESIDE_ITSELF: CopyCase = { verb: 'fsd', ref: F1, anchor: B1 }

// A locked row is not the consumer's to change: a choice made for it is refused by the report.
describe('copy - a choice for a locked shared row, reported', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// B1 holds C1; the copy lands in B1
		'F1 beside itself in B1, C1 mapped onto the C1 of B2 → MAPPING_CHOICE_LOCKED': {
			sourceXml: rolesXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const refused = reportCopy({
			document: source,
			copy: BESIDE_ITSELF,
			resolution: C1_ONTO_C2,
		}).then(() => 'reported', keyOf)
		await expect(refused).resolves.toBe('MAPPING_CHOICE_LOCKED')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply refuses the same choice given to a report made without it, nothing written.
describe('copy - a choice for a locked shared row, applied', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// B1 holds C1; the copy lands in B1; the report was made without the choice
		'F1 beside itself in B1, C1 mapped onto the C1 of B2 at apply → MAPPING_CHOICE_LOCKED, nothing written':
			{
				sourceXml: rolesXml,
				unexpectedQueries: [
					'//default:Function[@name="F1_1"]',
					'//v2019C1:FunctionCategory[@uuid="c2"]/v2019C1:FunctionCatRef[2]',
				],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(applyWithChoice({ document: source })).resolves.toBe('MAPPING_CHOICE_LOCKED')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Report the copy beside itself with no choice, then apply that report given the choice C1 onto the C1 of B2. */
async function applyWithChoice(params: { document: Scl.Document }): Promise<string> {
	const { document } = params
	const report = await reportCopy({ document, copy: BESIDE_ITSELF })
	return document
		.transaction(async function applyTheCopy(tx) {
			await tx.lifecycle.apply({
				...copyTarget({ sourceQuery: document.query, copy: BESIDE_ITSELF }),
				report,
				resolution: C1_ONTO_C2,
			})
		})
		.then(() => 'committed', keyOf)
}

/** Each shared row of the report, read for a person: source element, landing, why, locked or open, the candidates. */
function describeSharedRows(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'shared')
		.map(function describeRow(mapping) {
			const landing =
				mapping.mapping && 'existing' in mapping.mapping ? mapping.mapping.existing.id : '?'
			const candidates = mapping.candidates
				.map((candidate) => candidate.ref.id)
				.sort()
				.join(' ')
			const state = mapping.locked ? 'locked' : 'open'
			return `${mapping.tagName} ${mapping.id} → ${landing} (${mapping.reason}) ${state} [${candidates}]`
		})
}
