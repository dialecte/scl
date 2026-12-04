import { applyCopyFrom, ref, reportCopyFrom } from './copy-helpers'
import subFunctionXml from './fixtures/a-subfunction-to-copy.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-holding-nothing.xml?raw'
import projectSsdXml from './fixtures/another-ssd-of-the-project.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-subfunction-to-copy.xml: see fsd-copy-subfunction.test.ts (SF1 in F1 of B1, roles R2 and R, categories C2 and C1).
// another-ssd-of-the-project.xml: S9/VL9/B9 (t-b9) holds C1, C2 (c-other), R (r), R2 (r2) naming F0 (t-f0).
// another-ssd-holding-nothing.xml: S9/VL9 holds the empty bays B9 (t-b9) and B8.

const SF1 = ref('SubFunction', 'sf1')
const TO_B9: CopyCase = { verb: 'fsd', ref: SF1, anchor: ref('Bay', 't-b9') }
const TO_F0: CopyCase = { verb: 'fsd', ref: SF1, anchor: ref('Function', 't-f0') }
const IN_B9 = '//default:Bay[@name="B9"]'
const COPY_IN_B9 = `${IN_B9}/default:Function[@name="SF1"]`

// A SubFunction copied from another document of the project is placed as the tag the definition admits under its parent,
// with fresh uuids, the lineage as copied and no provenance.
describe('copy of a SubFunction from another document - the copy written', () => {
	type AppliedCase = SclTest.BaseXmlTestCase & { targetXml: string; copy: CopyCase }

	const testCases: SclTest.TestCases<AppliedCase> = {
		'SF1 to B9 → a Function of B9, fresh uuids, lineage as copied, no provenance': {
			sourceXml: subFunctionXml,
			targetXml: holdingNothingXml,
			copy: TO_B9,
			expectedQueries: [
				`${COPY_IN_B9}[@templateUuid="tsf1"]/default:SubFunction[@name="SF2"]/default:LNode`,
				`${COPY_IN_B9}/default:GeneralEquipment[@name="GE1"]`,
			],
			unexpectedQueries: [
				`${IN_B9}//*[@uuid="sf1" or @uuid="sf2" or @uuid="ln-a" or @uuid="ln-b"]`,
				`${COPY_IN_B9}//v2019C1:FunctionSclRef`,
				`${IN_B9}/default:SubFunction`,
			],
		},
		'SF1 to F0 of the document → a SubFunction of F0': {
			sourceXml: subFunctionXml,
			targetXml: projectSsdXml,
			copy: TO_F0,
			expectedQueries: [
				'//default:Function[@uuid="f0"]/default:SubFunction[@name="SF1"][@templateUuid="tsf1"]/default:SubFunction[@name="SF2"]',
			],
			unexpectedQueries: ['//default:Function[@uuid="f0"]/default:Function'],
		},
		// the Block input names F2's CSWI1 (ln-f2), which the target does not hold
		'SF1 to B9 → its Block input naming ln-f2 cleared, the copy otherwise whole': {
			sourceXml: subFunctionXml,
			targetXml: holdingNothingXml,
			copy: TO_B9,
			expectedQueries: [`${COPY_IN_B9}/default:LNode[@lnClass="XCBR"]`],
			unexpectedQueries: [`${COPY_IN_B9}//v2019C1:SourceRef[@sourceLNodeUuid="ln-f2"]`],
		},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<AppliedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy }),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Across documents the categories of the copy are matched or created; a role is matched by its uuid or name, else none is written.
describe('copy of a SubFunction from another document - the shared elements', () => {
	type SharedCase = SclTest.BaseXmlTestCase & { targetXml: string; copy: CopyCase }

	const testCases: SclTest.TestCases<SharedCase> = {
		// C2 classifies SF1; this target holds no category, so C2 is created in B9 (the next case: a C2 of another uuid is matched by name)
		'SF1 to B9 of a document holding no category → C2 created in B9, classifying the copy by its path':
			{
				sourceXml: subFunctionXml,
				targetXml: holdingNothingXml,
				copy: TO_B9,
				expectedQueries: [
					`${IN_B9}//v2019C1:FunctionCategory[@name="C2"]/v2019C1:FunctionCatRef[@function="S9/VL9/B9/SF1"][@functionUuid = ${COPY_IN_B9}/@uuid]`,
				],
				unexpectedQueries: ['//v2019C1:FunctionCategory[@name="C1"]'],
			},
		// R2 allocates SF1; the target holds R2 of the same uuid
		'SF1 to B9 of a document holding R2 → its R2 allocates the copy by its path, no second R2': {
			sourceXml: subFunctionXml,
			targetXml: projectSsdXml,
			copy: TO_B9,
			expectedQueries: [
				`//v2019C1:AllocationRole[@uuid="r2"]/v2019C1:FunctionRef[@function="S9/VL9/B9/SF1"][@functionUuid = ${COPY_IN_B9}/@uuid]`,
				'//v2019C1:AllocationRole[@uuid="r2"]/v2019C1:FunctionRef[@functionUuid="f0"]',
				// categories match by name: the target C2 (c-other) classifies the copy
				`//v2019C1:FunctionCategory[@uuid="c-other"]/v2019C1:FunctionCatRef[@function="S9/VL9/B9/SF1"][@functionUuid = ${COPY_IN_B9}/@uuid]`,
			],
			unexpectedQueries: [
				'(//v2019C1:FunctionCategory[@name="C2"])[2]',
				'(//v2019C1:AllocationRole[@name="R2"])[2]',
				'//v2019C1:AllocationRole[@uuid="r"]/v2019C1:FunctionRef[2]',
			],
		},
		// R2 has no role to map onto: the copy joins none and creates none
		'SF1 to B9 of a document holding no role → R2 is no row written: no role created, the copy placed':
			{
				sourceXml: subFunctionXml,
				targetXml: holdingNothingXml,
				copy: TO_B9,
				expectedQueries: [COPY_IN_B9],
				unexpectedQueries: ['//v2019C1:AllocationRole'],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<SharedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy }),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report: the role row of a document holding none is `create` (nothing is written for it), the one of a document
// holding it is matched by its uuid or name; the Block input told dropped.
describe('copy of a SubFunction from another document - the report', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		copy: CopyCase
		rows: string[]
		dropped: string[]
	}

	const testCases: SclTest.TestCases<ReportedCase> = {
		'SF1 to B9 of a document holding no category nor role → C2 and R2 rows create': {
			sourceXml: subFunctionXml,
			targetXml: holdingNothingXml,
			copy: TO_B9,
			rows: [
				'AllocationRole r2 → create',
				'FunctionCategory c2 → create',
				'FunctionCategory c3 → create',
			],
			dropped: ['source-signal block-input cleared'],
		},
		'SF1 to B9 of a document holding R2 → R2 onto its R2 by uuid, C2 onto the C2 of the target by name':
			{
				sourceXml: subFunctionXml,
				targetXml: projectSsdXml,
				copy: TO_B9,
				rows: [
					'AllocationRole r2 → t-r2',
					'FunctionCategory c2 → t-c-other',
					'FunctionCategory c3 → create',
				],
				dropped: ['source-signal block-input cleared'],
			},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<ReportedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await expectReported(
			reportCopyFrom({
				target,
				sourceQuery: source.query,
				copy: testCase.copy,
			}),
		)
		expect({ rows: describeRows(report), dropped: describeDropped(report) }).toEqual({
			rows: testCase.rows,
			dropped: testCase.dropped,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A copied function creates no role: a choice creating one is refused, by the report.
describe('copy of a SubFunction from another document - a role created, refused', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		'SF1 to B9, R2 chosen created → OPTION_NOT_AVAILABLE { mappings, create, r2 }': {
			sourceXml: subFunctionXml,
			targetXml: holdingNothingXml,
		},
	}

	async function act({ source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const resolution: Resolution = { mappings: new Map([['r2', { create: {} }]]) }
		const refused = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: TO_B9,
			resolution,
		}).then(
			() => 'reported',
			(error: unknown) => {
				const refusal = toDialecteError(error)
				return { key: refusal?.key, meta: refusal?.meta }
			},
		)
		await expect(refused).resolves.toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'mappings', value: 'create', sourceId: 'r2' },
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The shared rows of the report: the element and where it lands (an element of the document, or created). */
function describeRows(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'shared')
		.map(function describeRow(mapping) {
			const landing =
				mapping.mapping && 'existing' in mapping.mapping ? mapping.mapping.existing.id : 'create'
			return `${mapping.tagName} ${mapping.id} → ${landing}`
		})
		.sort()
}

/** Each reference the report tells dropped with no choice: its family, its holder, what is done to it. */
function describeDropped(report: DiffReport): string[] {
	return (report.warnings ?? [])
		.flatMap((warning) =>
			warning.code === 'copy-reference-dropped'
				? [`${warning.family} ${warning.holder.id} ${warning.effect}`]
				: [],
		)
		.sort()
}

/** A report a copy is expected to give, its refusal an assertion failure rather than an error thrown. */
async function expectReported(reporting: Promise<DiffReport>): Promise<DiffReport> {
	const outcome = await reporting.then(
		(report) => ({ report, refusal: undefined as string | undefined }),
		(error: unknown) => ({
			report: undefined,
			refusal: toDialecteError(error)?.key ?? String(error),
		}),
	)
	expect(outcome.refusal).toBeUndefined()
	return outcome.report as DiffReport
}
