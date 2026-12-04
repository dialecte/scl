import { applyCopy, applyCopyFrom, ref, reportCopyFrom } from './copy-helpers'
import roleXml from './fixtures/an-application-with-a-role-over-a-foreign-function.xml?raw'
import holdingFunctionXml from './fixtures/another-ssd-holding-a-function.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-holding-nothing.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type {
	DecisionMap,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// an-application-with-a-role-over-a-foreign-function.xml: S1/VL1/B1 holds the role R (r) allocating F1 and F9 (r-f9, F9 in
// B3, composed by no application); A1 composing F1 and F2, holding an AllocationRoleRef to R; F1, F2, F3. B3 holds F4 and F9.
// another-ssd-holding-nothing.xml: S9/VL9/B9 and B8, empty.
// another-ssd-holding-a-function.xml: S9/VL9/B9 empty; B8 holds F9 (f9, record t-f9).

const A1_TO_B9: CopyCase = {
	verb: 'asd',
	ref: ref('Application', 'a1'),
	anchor: ref('Bay', 't-b9'),
}
const APPLICATION_A1 = ref('Application', 'a1')
const BAY_B2 = ref('Bay', 'b2')
const ROLE_R = '//v2019C1:AllocationRole[@name="R"]'
const COPIED_F1 = '//default:Bay[@name="B9"]/default:Function[@name="F1"]'

// An application copied from another document brings the role it refers to when the target holds none: that role keeps
// the references to the functions the copy places, and drops every other one, told as dropped.
describe('asd copy from another document - the role the copy creates', () => {
	type RoleCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		decide?: (report: DiffReport) => DecisionMap
	}

	const testCases: SclTest.TestCases<RoleCase> = {
		'A1 to B9 of a document holding no role → R created naming the copy of F1 only, the reference to F9 dropped':
			{
				sourceXml: roleXml,
				targetXml: holdingNothingXml,
				expectedQueries: [
					`${ROLE_R}/v2019C1:FunctionRef[@function="S9/VL9/B9/F1"][@functionUuid = ${COPIED_F1}/@uuid]`,
				],
				unexpectedQueries: [
					`${ROLE_R}/v2019C1:FunctionRef[@functionUuid="f9"]`,
					`${ROLE_R}/v2019C1:FunctionRef[2]`,
					'//*[@functionUuid="f9"]',
				],
			},
		// F9 (f9) is in the document: the reference to it stays
		'A1 to B9 of a document holding F9 → R created naming the copy of F1 and F9 (the document holds it)':
			{
				sourceXml: roleXml,
				targetXml: holdingFunctionXml,
				expectedQueries: [
					`${ROLE_R}/v2019C1:FunctionRef[@function="S9/VL9/B9/F1"][@functionUuid = ${COPIED_F1}/@uuid]`,
					`${ROLE_R}/v2019C1:FunctionRef[@function="S9/VL9/B8/F9"][@functionUuid="f9"]`,
				],
			},
		// the reference to F9 is a group the consumer may skip: skipped, the role never names F9
		'A1 to B9 of a document holding F9, the function-reference group skipped → R created naming the copy of F1 only':
			{
				sourceXml: roleXml,
				targetXml: holdingFunctionXml,
				decide: decideGroups({ 'outside-references:function-reference': 'skip' }),
				expectedQueries: [
					`${ROLE_R}/v2019C1:FunctionRef[@function="S9/VL9/B9/F1"][@functionUuid = ${COPIED_F1}/@uuid]`,
				],
				unexpectedQueries: [
					'//*[@functionUuid="f9"][ancestor::v2019C1:AllocationRole]',
					`${ROLE_R}/v2019C1:FunctionRef[2]`,
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<RoleCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({ target, sourceQuery: source.query, copy: A1_TO_B9, decide: testCase.decide }),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report tells it: one warning for the reference to F9 (its code, holder, family and effect), and a group of the
// references leaving the copy for the one the target holds; no second warning for the same holder.
describe('asd copy from another document - the role reported', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		warnings: unknown[]
		groups: string[]
	}

	const testCases: SclTest.TestCases<ReportedCase> = {
		'A1 to B9 of a document holding no role → copy-reference-dropped for r-f9, deleted, and no reference-not-placed for it':
			{
				sourceXml: roleXml,
				targetXml: holdingNothingXml,
				warnings: [
					{
						code: 'copy-reference-dropped',
						family: 'function-reference',
						holder: { tagName: 'FunctionRef', id: 'r-f9' },
						effect: 'deleted',
					},
				],
				groups: [],
			},
		// V1: on the base the role's reference sits in no group
		'A1 to B9 of a document holding F9 → the reference to F9 a group kept by default, nothing dropped':
			{
				sourceXml: roleXml,
				targetXml: holdingFunctionXml,
				warnings: [],
				groups: ['outside-references:function-reference accept: r-f9 -> t-f9 deleted'],
			},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<ReportedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportCopyFrom({ target, sourceQuery: source.query, copy: A1_TO_B9 })
		expect({ warnings: describeWarnings(report), groups: describeGroups(report) }).toEqual({
			warnings: testCase.warnings,
			groups: testCase.groups,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Inside one document the role is the document's own: nothing of it is dropped.
describe('asd copy inside one document - the role untouched', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'A1 to B2 → R still allocates F1 and F9, the copy of F1 added to it': {
			sourceXml: roleXml,
			expectedQueries: [
				'//v2019C1:AllocationRole[@uuid="r"]/v2019C1:FunctionRef[@functionUuid="f9"]',
				'//v2019C1:AllocationRole[@uuid="r"]/v2019C1:FunctionRef[@functionUuid="f1"]',
			],
			unexpectedQueries: ['(//v2019C1:AllocationRole)[2]'],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({
				document: source,
				copy: { verb: 'asd', ref: APPLICATION_A1, anchor: BAY_B2 },
			}),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The warnings the report holds: the dropped references and the placements it says no more about. */
function describeWarnings(report: DiffReport): unknown[] {
	return (report.warnings ?? []).flatMap((warning): unknown[] => {
		if (warning.code === 'copy-reference-dropped') {
			return [
				{
					code: warning.code,
					family: warning.family,
					holder: { tagName: warning.holder.tagName, id: warning.holder.id },
					effect: warning.effect,
				},
			]
		}
		return warning.code === 'reference-not-placed' ? [{ code: warning.code }] : []
	})
}

/** Each group of references the report lists: id, suggestion, its rows. */
function describeGroups(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.kind === 'references')
		.map(function describeGroup(group) {
			const rows = (group.references ?? [])
				.map((row) => `${row.holder.id} -> ${row.target.id} ${row.effect}`)
				.sort()
				.join(', ')
			return `${group.id} ${group.suggestedAction}: ${rows}`
		})
		.sort()
}

/** The consumer's decision for groups by id: every other group at its suggestion. */
function decideGroups(
	groups: Readonly<Record<string, GroupDecision>>,
): (report: DiffReport) => DecisionMap {
	return function decide() {
		return new Map(Object.entries(groups))
	}
}
