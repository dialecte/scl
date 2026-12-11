import { applyCopy, copyTarget, reportCopy } from './copy-helpers'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { decideFamilies, iedCopyOf } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type { ApplyResult } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes P2 through two GOOSE inputs of gcb1 (one with an internal address), two report inputs
// (rcb1 has room for another client, rcb2 none), supervises gcb1 with an LGOS and has an output naming P2 holding nothing
// else. P2 subscribes P9 and P8 (P8 has the fixed engineering right).

// The report an apply returns is the effective one: its warnings are those of the copy as decided, in a dry run as in a
// commit; the report given to the apply keeps its own.
describe('ied copy - the effective warnings, applied', () => {
	type EffectiveCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		/** The decision on each family of references; `ied: 'skip'` skips the IED's own group. */
		families: Record<string, 'accept' | 'skip'>
		run: 'dry-run' | 'commit'
		/**
		 * The warnings of `ApplyResult.report`, each `<code> <reason or source tag>`, among {@link EFFECTIVE_CODES}, and
		 * whether the report lists any warning at all.
		 */
		expected: { warnings: string[]; listed: boolean }
	}

	const testCases: SclTest.TestCases<EffectiveCase> = {
		// P1: gcb1 twice, rcb1 with room, rcb2 full; an output; a supervision of gcb1
		'P1, inputs kept, dry run → rcb2 cannot register it: input-not-registered full; the output dropped, not written':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p1'),
				families: { input: 'accept' },
				run: 'dry-run',
				expected: {
					warnings: [
						'input-not-registered full',
						'input-removed ExtCtrl a0000000-0000-4000-8000-000000000006',
					],
					listed: true,
				},
			},
		// P1: gcb1 twice, rcb1 with room, rcb2 full; an output to P2 holding nothing else; a supervision of gcb1
		'P1, inputs kept, committed → the same warnings as the dry run': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p1'),
			families: { input: 'accept' },
			run: 'commit',
			expected: {
				warnings: [
					'input-not-registered full',
					'input-removed ExtCtrl a0000000-0000-4000-8000-000000000006',
				],
				listed: true,
			},
		},
		// P1: gcb1 twice, rcb1 with room, rcb2 full; an output to P2 holding nothing else; a supervision of gcb1
		'P1, nothing kept, dry run → the cut of each input, the output and the supervision; no input-not-registered':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p1'),
				families: {},
				run: 'dry-run',
				expected: {
					warnings: [
						'input-incomplete ExtRef a0000000-0000-4000-8000-000000000001',
						'input-incomplete ExtRef a0000000-0000-4000-8000-000000000003',
						'input-incomplete ExtRef a0000000-0000-4000-8000-000000000004',
						'input-removed ExtCtrl a0000000-0000-4000-8000-000000000006',
						'input-removed ExtRef a0000000-0000-4000-8000-000000000002',
						'input-unbound ExtRef a0000000-0000-4000-8000-000000000001',
						'input-unbound ExtRef a0000000-0000-4000-8000-000000000003',
						'input-unbound ExtRef a0000000-0000-4000-8000-000000000004',
						'supervision-source-absent LN a0000000-0000-4000-8000-000000000007',
					],
					listed: true,
				},
			},
		// P2: gcb9 of P9, gcb8 of P8 (fixed)
		'P2, inputs kept, dry run → P8 fixed: input-not-registered fixed': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			families: { input: 'accept' },
			run: 'dry-run',
			expected: { warnings: ['input-not-registered fixed'], listed: true },
		},
		// P1: gcb1 twice, rcb1 with room, rcb2 full; an output to P2 holding nothing else; a supervision of gcb1
		'P1, the IED skipped, dry run → nothing written, no warning': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p1'),
			families: { ied: 'skip' },
			run: 'dry-run',
			expected: { warnings: [], listed: false },
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<EffectiveCase>): Promise<void> {
		const applied = await applyForResult({ document: source, testCase })
		const { report } = applied.result
		const warnings = await effectiveWarnings({ query: source.query, report })
		expect({ warnings, listed: report.warnings !== undefined }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('ied copy - the report given to the apply', () => {
	type GivenCase = SclTest.BaseXmlTestCase & { copy: CopyCase; families: Record<string, 'accept'> }

	const testCases: SclTest.TestCases<GivenCase> = {
		// P1: gcb1 twice, rcb1 with room, rcb2 full; an output to P2 holding nothing else; a supervision of gcb1
		'P1, inputs kept → the report given keeps its own warnings after the apply': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p1'),
			families: { input: 'accept' },
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<GivenCase>): Promise<void> {
		const applied = await applyForResult({
			document: source,
			testCase: { ...testCase, run: 'dry-run' },
		})
		expect(applied.given.warnings).toEqual(applied.givenBefore)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The report before any decision describes each group at its suggested action, the drop: an output holding nothing but its
// binding is told left out, not written without its binding.
describe('ied copy - the output, reported before the decision', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; expected: string[] }

	const testCases: SclTest.TestCases<ReportedCase> = {
		// P1: an output to P2 holding nothing else
		'P1 → input-removed for its output, no input-unbound for it': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p1'),
			expected: ['input-removed ExtCtrl a0000000-0000-4000-8000-000000000006'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
		const report = await reportCopy({ document: source, copy: testCase.copy })
		const warnings = await effectiveWarnings({ query: source.query, report })
		expect(warnings.filter((warning) => warning.includes('ExtCtrl'))).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An output kept is written as the source holds it: its signal and the uuid of the logical node it controls.
describe('ied copy - an output kept, written', () => {
	type KeptCase = SclTest.BaseXmlTestCase & { copy: CopyCase; families: Record<string, 'accept'> }

	const testCases: SclTest.TestCases<KeptCase> = {
		// P1: an output to P2's GGIO1 Ind holding nothing else
		'P1, its outputs kept → P1_1’s output keeps its signal and the uuid of P2’s logical node': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p1'),
			families: { output: 'accept' },
			expectedQueries: [
				'//default:IED[@name="P1_1"]//default:ExtCtrl[@iedName="P2"][@ldInst="LD0"][@lnClass="GGIO"][@lnInst="1"][@doName="Ind"][@lnUuid="a0000000-0000-4000-8000-000000000005"]',
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<KeptCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({
				document: source,
				copy: testCase.copy,
				decide: decideFamilies(testCase.families),
			}),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The codes the effective-warning rows compare. */
const EFFECTIVE_CODES: readonly string[] = [
	'input-not-registered',
	'input-removed',
	'input-unbound',
	'input-incomplete',
	'supervision-source-absent',
]

/** Report the copy, decide it, apply it in a dry run or a commit: the result, the report given, its warnings before. */
async function applyForResult(params: {
	document: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	testCase: {
		copy: CopyCase
		families: Record<string, 'accept' | 'skip'>
		run: 'dry-run' | 'commit'
	}
}): Promise<{ result: ApplyResult; given: DiffReport; givenBefore: DiffReport['warnings'] }> {
	const { document, testCase } = params
	const target = copyTarget({ sourceQuery: document.query, copy: testCase.copy })
	const given = await reportCopy({ document, copy: testCase.copy })
	const givenBefore = structuredClone(given.warnings)
	const decisions = decisionsOf({ report: given, families: testCase.families })
	let result: ApplyResult | undefined
	async function write(tx: Scl.Transaction): Promise<void> {
		result = await tx.lifecycle.apply({ ...target, report: given, resolution: { decisions } })
	}
	if (testCase.run === 'commit') await document.transaction(write)
	else await (await document.prepare(write)).discard()
	if (!result) throw new Error('the apply returned nothing')
	return { result, given, givenBefore }
}

/** The decisions of a case: each family's group, and the IED's own group when `ied` is named. */
function decisionsOf(params: {
	report: DiffReport
	families: Record<string, 'accept' | 'skip'>
}): DecisionMap {
	const { report, families } = params
	const { ied, ...references } = families
	const decisions = decideFamilies(references)(report)
	if (ied) {
		const iedGroup = report.instances
			.flatMap((instance) => instance.groups)
			.find((group) => group.primary.tagName === 'IED')
		if (!iedGroup) throw new Error('the report lists no group of the IED')
		decisions.set(iedGroup.id, ied)
	}
	return decisions
}

/** The warnings of a report among {@link EFFECTIVE_CODES}, each `<code> <reason>` or `<code> <source tag> <its uuid>`, sorted. */
async function effectiveWarnings(params: {
	query: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']['query']
	report: DiffReport
}): Promise<string[]> {
	const { query, report } = params
	const listed = (report.warnings ?? []).filter((warning) => EFFECTIVE_CODES.includes(warning.code))
	const described = await Promise.all(
		listed.map(async function describeWarning(warning) {
			if ('reason' in warning && typeof warning.reason === 'string')
				return `${warning.code} ${warning.reason}`
			if (!('source' in warning)) return warning.code
			const ref = warning.source as Scl.Ref<Scl.ElementsOf>
			const record = await query.any.getRecord(ref)
			const uuid = record ? readAttribute({ record, name: 'uuid', defaults: 'none' }) : ''
			return `${warning.code} ${ref.tagName} ${uuid}`.trim()
		}),
	)
	return described.sort()
}
