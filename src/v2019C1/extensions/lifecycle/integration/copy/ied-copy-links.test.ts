import { applyCopy, reportCopy } from './copy-helpers'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import {
	decideFamilies,
	iedCopyOf,
	iedNamed,
	referenceRows,
	warningCodes,
	warningsOf,
} from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes P2 through two GOOSE inputs of gcb1 (one with an internal address), two report inputs
// (rcb1 has room for another client, rcb2 none), supervises gcb1 with an LGOS and has an output naming P2. P2 lists P1 on
// gcb1, rcb1 and rcb2, holds an association with P1, subscribes P9 and P8 (P8 has the fixed engineering right), and
// supervises its own gcb1. P6 subscribes its own gcb6, which lists P6.

const P1_COPY = iedNamed('P1_1')
const P2 = iedNamed('P2')

// What other IEDs list of the original is not the copy's: the subscribers of the original's control blocks do not
// subscribe to the copy, whatever the consumer decides.
describe('ied copy - the subscribers of the copied blocks', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: CopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// P2 beside itself
		'P2 beside itself → the copy’s gcb1 lists nobody, its report blocks no client; P2’s still list P1':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${iedNamed('P2_1')}//default:GSEControl[@name="gcb1"]`,
					`${iedNamed('P2_1')}//default:ReportControl[@name="rcb1"]`,
					`${P2}//default:GSEControl[@name="gcb1"]/default:IEDName[.="P1"]`,
					`${P2}//default:ReportControl[@name="rcb1"]//default:ClientLN[@iedName="P1"]`,
				],
				unexpectedQueries: [
					`${iedNamed('P2_1')}//default:IEDName`,
					`${iedNamed('P2_1')}//default:ClientLN`,
				],
			},
		// P6's gcb6 lists P6 itself: inside the copy
		'P6 beside itself → the copy subscribes its own gcb6, which lists the copy': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p6'),
			expectedQueries: [
				`${iedNamed('P6_1')}//default:ExtRef[@iedName="P6_1"][@srcCBName="gcb6"]`,
				`${iedNamed('P6_1')}//default:GSEControl[@name="gcb6"]/default:IEDName[.="P6_1"]`,
			],
			unexpectedQueries: [
				`${iedNamed('P6_1')}//default:*[@iedName="P6"]`,
				`${iedNamed('P6_1')}//default:IEDName[.="P6"]`,
			],
		},
		// P2 beside itself
		'P2 beside itself → the association of the copy kept': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expectedQueries: [`${iedNamed('P2_1')}//default:Association[@iedName="P1"]`],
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

// The report of the copy of a subscriber lists the links with the other IEDs per family, dropped by default.
describe('ied copy - the links with other IEDs, reported', () => {
	type LinksCase = SclTest.BaseXmlTestCase & { copy: CopyCase; expected: string[] }

	const testCases: SclTest.TestCases<LinksCase> = {
		// P1 beside itself
		'P1 beside itself → an input group (inputs with an internal address cleared, the one without deleted, naming P2’s blocks) and an output group (the output, nothing of its own, deleted), both skipped by default':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p1'),
				expected: [
					'outside-references:input skip: ExtRef cleared -> GSEControl, ExtRef cleared -> ReportControl, ExtRef cleared -> ReportControl, ExtRef deleted -> GSEControl',
					'outside-references:output skip: ExtCtrl deleted -> LN',
				],
			},
		// P2 beside itself
		'P2 beside itself → an input group for its inputs from P9 and P8 only, skipped by default, no group for the subscribers left out':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expected: [
					'outside-references:input skip: ExtRef cleared -> GSEControl, ExtRef cleared -> GSEControl',
				],
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<LinksCase>): Promise<void> {
		const groups = reportCopy({ document: source, copy: testCase.copy }).then(describeGroups)
		await expect(groups).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What the copy leaves out or clears is told by a warning of the report.
describe('ied copy - the links cut, warned', () => {
	type WarnedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; expected: string[] }

	const testCases: SclTest.TestCases<WarnedCase> = {
		// P1 beside itself
		'P1 beside itself → the supervision of gcb1 cleared: supervision-source-absent': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p1'),
			expected: ['supervision-source-absent'],
		},
		// P2 beside itself
		'P2 beside itself → the subscribers of its blocks left out: ied-reference-left-out': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expected: ['ied-reference-left-out'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<WarnedCase>): Promise<void> {
		const codes = reportCopy({ document: source, copy: testCase.copy }).then((report) =>
			warningCodes(report).filter((code) => testCase.expected.includes(code)),
		)
		await expect(codes).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The copy of a subscriber with nothing decided is written with the drop shape: an input with an internal address kept
// without its source, the other inputs not written, an output holding nothing but its binding not written, the
// supervision cleared; nobody lists the copy.
describe('ied copy - the links dropped, written', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P1 beside itself, nothing decided
		'P1 beside itself, nothing decided → inputs with an address kept without a source, the others not written':
			{
				sourceXml: iedsXml,
				expectedQueries: [
					`${P1_COPY}//default:ExtRef[@intAddr="in1"][not(@iedName)][not(@srcCBName)]`,
					`${P1_COPY}//default:ExtRef[@intAddr="in3"][not(@iedName)]`,
					`${iedNamed('P1')}//default:ExtRef[@intAddr="in1"][@iedName="P2"][@srcCBName="gcb1"]`,
				],
				unexpectedQueries: [
					`${P1_COPY}//default:ExtRef[not(@intAddr)]`,
					`${P1_COPY}//default:ExtRef[@iedName="P2"]`,
				],
			},
		// P1 beside itself, nothing decided
		'P1 beside itself, nothing decided → the output, nothing of its own, not written, the supervision cleared':
			{
				sourceXml: iedsXml,
				expectedQueries: [`${P1_COPY}//default:LN[@lnClass="LGOS"]`],
				unexpectedQueries: [
					`${P1_COPY}//default:ExtCtrl`,
					`${P1_COPY}//default:Outputs`,
					`${P1_COPY}//default:Val[.="P2LD0/LLN0.gcb1"]`,
					`//default:IEDName[.="P1_1"]`,
					`//default:ClientLN[@iedName="P1_1"]`,
				],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: iedCopyOf('p1') })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The copy of a subscriber with its links kept is registered on the control blocks it names: an IEDName on a GOOSE block,
// a client on a report block with room; a block with no room, or of a publisher with the fixed right, registers nothing and its
// inputs fall back to the drop shape, said by a warning.
describe('ied copy - the links kept, registered on the publishers', () => {
	type KeptCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		/** The families the copy's references hold, each kept: only those the report lists. */
		families: Record<string, 'accept'>
	}

	const testCases: SclTest.TestCases<KeptCase> = {
		// P1 beside itself, inputs and outputs kept
		'P1 beside itself, inputs and outputs kept → the copy’s inputs as written, its supervision kept, gcb1 lists P1_1, rcb1 a client of P1_1':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p1'),
				families: { input: 'accept', output: 'accept' },
				expectedQueries: [
					`${P1_COPY}//default:ExtRef[@intAddr="in1"][@iedName="P2"][@srcCBName="gcb1"]`,
					`${P1_COPY}//default:ExtRef[@intAddr="in3"][@iedName="P2"][@srcCBName="rcb1"]`,
					`${P1_COPY}//default:Val[.="P2LD0/LLN0.gcb1"]`,
					`${P2}//default:GSEControl[@name="gcb1"]/default:IEDName[.="P1_1"][@apRef="AP1"]`,
					`${P2}//default:ReportControl[@name="rcb1"]//default:ClientLN[@iedName="P1_1"][@lnClass="GGIO"]`,
					`${P2}//default:GSEControl[@name="gcb1"]/default:IEDName[.="P1"]`,
					`${P1_COPY}//default:ExtCtrl[@iedName="P2"]`,
				],
				unexpectedQueries: [
					`(${P2}//default:GSEControl[@name="gcb1"]/default:IEDName[.="P1_1"])[2]`,
				],
			},
		// P1 beside itself, inputs kept, rcb2 at its maximum
		'P1 beside itself, inputs kept, rcb2 at its maximum → nothing registered on rcb2, its input dropped to its internal address':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p1'),
				families: { input: 'accept', output: 'accept' },
				expectedQueries: [
					`${P1_COPY}//default:ExtRef[@intAddr="in4"][not(@iedName)][not(@srcCBName)]`,
				],
				unexpectedQueries: [
					`${P2}//default:ReportControl[@name="rcb2"]//default:ClientLN[@iedName="P1_1"]`,
				],
			},
		// P2 beside itself, the input family decided alone, P8 fixed
		'P2 beside itself, only the input family decided (P2 has no output group), P8 fixed → P9’s gcb9 lists P2_1, P8’s block untouched, the input from P8 dropped to its internal address':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				families: { input: 'accept' },
				expectedQueries: [
					`${iedNamed('P9')}//default:GSEControl[@name="gcb9"]/default:IEDName[.="P2_1"]`,
					`${iedNamed('P2_1')}//default:ExtRef[@intAddr="in9"][@iedName="P9"]`,
					`${iedNamed('P2_1')}//default:ExtRef[@intAddr="in8"][not(@iedName)]`,
				],
				unexpectedQueries: [`${iedNamed('P8')}//default:IEDName`],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<KeptCase>): Promise<SclTest.ActResult> {
		const kept = decideFamilies(testCase.families)
		await expect(applyCopy({ document: source, copy: testCase.copy, decide: kept })).resolves.toBe(
			'committed',
		)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report of a copy says on each input row what the copy takes on the publisher's block; the blocks that cannot
// register it are warned of only once the inputs are kept (the apply's report); the registrations are in the rows only,
// never in the other IEDs' impacts.
describe('ied copy - the registrations, reported', () => {
	type RegisteredCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		expected: { kinds: string[]; reasons: string[] }
	}

	const testCases: SclTest.TestCases<RegisteredCase> = {
		// P1 subscribes gcb1 (twice), rcb1 (room for a client) and rcb2 (full)
		'P1 beside itself → the input rows say client, full, iedname, iedname; no input-not-registered before the inputs are kept':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p1'),
				expected: { kinds: ['client', 'full', 'iedname', 'iedname'], reasons: [] },
			},
		// P2 subscribes gcb9 of P9 and gcb8 of P8, whose right is fixed
		'P2 beside itself → the input rows say fixed, iedname; no input-not-registered before the inputs are kept':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expected: { kinds: ['fixed', 'iedname'], reasons: [] },
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<RegisteredCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: testCase.copy }).then(
			function summarize(report) {
				return {
					kinds: referenceRows(report)
						.flatMap((row) => (row.registration ? [row.registration.kind] : []))
						.sort(),
					reasons: warningsOf({ report, code: 'input-not-registered' })
						.map((warning) => warning.reason)
						.sort(),
					impacts: report.otherIedImpacts ?? [],
				}
			},
		)
		await expect(reported).resolves.toEqual({ ...testCase.expected, impacts: [] })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** Each group of references a report lists, `id suggestion: holder effect -> target, ...`, sorted. */
function describeGroups(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.kind === 'references')
		.map(function describeGroup(group) {
			const rows = (group.references ?? [])
				.map((row) => `${row.holder.tagName} ${row.effect} -> ${row.target.tagName}`)
				.sort()
				.join(', ')
			return `${group.id} ${group.suggestedAction}: ${rows}`
		})
		.sort()
}
