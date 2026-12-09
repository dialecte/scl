import { applyCopy, reportCopy } from './copy-helpers'
import ssdXml from './fixtures/an-ssd-with-a-specification-ied.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes P2 (a GOOSE, an input without internal address, an LGOS, an output); P2 is a real
// IED (from an ICD, with a Private, a template uuid, a minimum SCD file naming the project's Header, a second LDevice
// with an ldName, an association) publishing gcb1 (listing P1), rcb1 (a client P1), an SV block, subscribing P9 and P8;
// an LNode of B1 is bound to P2's GGIO1.

const P2 = iedNamed('P2')
const P2_COPY = iedNamed('P2_1')

// An IED is copied beside itself in its document: a new IED under the next free name holding everything the original
// holds under fresh uuids, its lineage, source files and private data as copied, its types reused, nothing else changed.
describe('ied copy - the IED written', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: CopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// P2 beside itself: P2 is taken
		'P2 beside itself → IED P2_1 under SCL with fresh uuids, its lineage, source files and private data as copied':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}[@uuid != ${P2}/@uuid][@templateUuid = ${P2}/@templateUuid][@manufacturer="ACME"]`,
					`${P2_COPY}/default:IEDSourceFiles/default:SclFileReference[@fileType="ICD"][@fileName="P2.icd"]`,
					`${P2_COPY}/default:Private[@type="acme-settings"]`,
					`${P2_COPY}//default:LDevice[@inst="LD1"][@ldName]`,
				],
				unexpectedQueries: [`${P2_COPY}//*[@uuid = ${P2}//*/@uuid]`, '//default:IED[@name="P2_2"]'],
			},
		// P2 beside itself
		'P2 beside itself → the data types reused: the copy’s logical nodes name the original’s types, none added':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}//default:LN[@lnType="GGIO_T"]`,
					`${P2_COPY}//default:LN0[@lnType="LLN0_T"]`,
				],
				unexpectedQueries: [
					'(//default:LNodeType[@id="GGIO_T"])[2]',
					'//default:LNodeType[@id="GGIO_T_1"]',
				],
			},
		// P2 beside itself
		'P2 beside itself → the copy’s data set entries name the copy’s logical node, the original’s name the original’s':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}//default:FCDA[@lnUuid = ${P2_COPY}//default:LN[@lnClass="GGIO"]/@uuid]`,
					`${P2}//default:FCDA[@lnUuid = ${P2}//default:LN[@lnClass="GGIO"]/@uuid]`,
				],
			},
		// an LNode of B1 is bound to P2's GGIO1
		'P2 beside itself → no LNode names P2_1, the bound LNode still names P2': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expectedQueries: ['//default:LNode[@iedName="P2"]'],
			unexpectedQueries: [
				'//default:LNode[@iedName="P2_1"]',
				`//default:LNode[@lnUuid = ${P2_COPY}//@uuid]`,
			],
		},
		// P2 beside itself
		'P2 beside itself → P2, its connections, its control blocks, P1 and P9 unchanged': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expectedQueries: [
				`${P2}//default:GSEControl[@name="gcb1"]/default:IEDName[.="P1"]`,
				'//default:ConnectedAP[@iedName="P2"][@apName="AP1"]',
				`${iedNamed('P1')}//default:ExtRef[@iedName="P2"][@intAddr="in1"]`,
				`${iedNamed('P9')}//default:GSEControl[@name="gcb9"]/default:IEDName[.="P2"]`,
			],
		},
		// P2 beside itself
		'P2 beside itself → the configuration revision of every copied control block is the original’s':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}//default:GSEControl[@name="gcb1"][@confRev="1"]`,
					`${P2_COPY}//default:ReportControl[@name="rcb1"][@confRev="1"]`,
					`${P2_COPY}//default:SampledValueControl[@name="smv1"][@confRev="1"]`,
				],
			},
		// P2 beside itself
		'P2 beside itself → what names P2 as an object reference inside the copy names P2_1': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expectedQueries: [
				`${P2_COPY}//default:Val[.="P2_1LD0/LLN0.gcb1"]`,
				`${P2}//default:Val[.="P2LD0/LLN0.gcb1"]`,
			],
			unexpectedQueries: [`${P2_COPY}//default:Val[.="P2LD0/LLN0.gcb1"]`],
		},
		// P2 holds a free-text value spelling like an object reference, beside the object reference proper
		'P2 beside itself → a free-text value spelling P2’s device stays as written, the object reference beside it follows':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}//default:DAI[@name="d"]/default:Val[.="P2LD0/LLN0.gcb2"]`,
					`${P2_COPY}//default:DAI[@name="setSrcRef"]/default:Val[.="P2_1LD0/LLN0.gcb1"]`,
				],
				unexpectedQueries: [`${P2_COPY}//default:Val[.="P2_1LD0/LLN0.gcb2"]`],
			},
		// P2 holds an object reference its definition does not let the file set (no value import)
		'P2 beside itself → an object reference the definition does not let the file set stays as written in the copy':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}//default:DAI[@name="ref"]/default:Val[.="P2LD0/LLN0.gcb3"]`,
					`${P2_COPY}//default:DAI[@name="ref"]/default:Val[.="AuxLD_1/GGIO3.Ind"]`,
				],
				unexpectedQueries: [`${P2_COPY}//default:Val[.="P2_1LD0/LLN0.gcb3"]`],
			},
		// P2 lists the project's Header file already
		'P2 beside itself → one minimum SCD file entry per file in the copy, none added for the project’s file again':
			{
				sourceXml: iedsXml,
				copy: iedCopyOf('p2'),
				expectedQueries: [
					`${P2_COPY}/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileName="project"]`,
				],
				unexpectedQueries: [`(${P2_COPY}//default:MinRequestedSCDFile[@fileName="project"])[2]`],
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

// The copy of a specification IED (an IED of an SSD no device file stands behind) is a specification IED: it names no
// device file; the copy of the real one above names its ICD.
describe('ied copy - a specification IED from an SSD', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// S1 of an SSD beside itself
		'S1 of an SSD beside itself → S1_1 written, naming no source file': {
			sourceXml: ssdXml,
			expectedQueries: [iedNamed('S1_1'), iedNamed('S1')],
			unexpectedQueries: [`${iedNamed('S1_1')}/default:IEDSourceFiles`],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({
				document: source,
				copy: { ...iedCopyOf('s1'), anchor: { tagName: 'SCL', id: 'ssd' } },
			}),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The copy is classified like any IED: a copy of a real IED names its source file and is implemented, the copy of a
// specification IED names none and is a specification.
describe('ied copy - the kind of the copy', () => {
	type KindCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		expected: Record<string, string>
	}

	const testCases: SclTest.TestCases<KindCase> = {
		// P2 beside itself
		'P2 beside itself → P2_1 implemented, P2 implemented': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expected: {
				P1: 'specification',
				P2: 'implemented',
				P2_1: 'implemented',
				P6: 'specification',
				P7: 'specification',
				P8: 'specification',
				P9: 'specification',
			},
			expectedQueries: [iedNamed('P2_1')],
		},
		// S1 of an SSD beside itself
		'S1 of an SSD beside itself → S1_1 specification, S1 specification': {
			sourceXml: ssdXml,
			copy: { ...iedCopyOf('s1'), anchor: { tagName: 'SCL', id: 'ssd' } },
			expected: { S1: 'specification', S1_1: 'specification' },
			expectedQueries: [iedNamed('S1_1')],
		},
	}

	async function act({
		source,
		testCase,
	}: SclTest.ActParams<KindCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		const classified = await source.query.lifecycle.classifyIeds()
		const kinds = Object.fromEntries(classified.map(({ name, kind }) => [name, kind]))
		expect(kinds).toEqual(testCase.expected)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A name the consumer types for the copy that is taken is numbered too.
describe('ied copy - the name typed for the copy', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2 beside itself, P1 typed (taken)
		'P2 beside itself, P1 typed (taken) → IED P1_1 written, no IED P2_1': {
			sourceXml: iedsXml,
			expectedQueries: [iedNamed('P1_1')],
			unexpectedQueries: [iedNamed('P2_1')],
		},
	}

	function typeName(report: DiffReport): NonNullable<Resolution['decisions']> {
		const group = report.instances
			.flatMap((instance) => instance.groups)
			.find((candidate) => candidate.keyTaken)
		return new Map([[group?.id ?? '', { action: 'accept', values: { name: 'P1' } }]])
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({ document: source, copy: iedCopyOf('p2'), decide: typeName }),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report names the key the copy takes, as the apply writes it; a refusing consumer waits for a name.
describe('ied copy - the key taken, reported', () => {
	type NameCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		expected: { taken: string; proposed: string; requiresDecision?: string }
	}

	const testCases: SclTest.TestCases<NameCase> = {
		// P2 beside itself
		'P2 beside itself → IEDKey name=P2 taken by P2, P2_1 proposed': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expected: { taken: 'P2', proposed: 'P2_1' },
		},
		// P2 beside itself, collisions refused
		'P2 beside itself, collisions refused → the group waits for a decision, name-taken': {
			sourceXml: iedsXml,
			copy: { ...iedCopyOf('p2'), collisions: 'refuse' },
			expected: { taken: 'P2', proposed: 'P2_1', requiresDecision: 'name-taken' },
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<NameCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: testCase.copy }).then(
			function summarize(report) {
				const group = report.instances
					.flatMap((instance) => instance.groups)
					.find((candidate) => candidate.keyTaken)
				return {
					constraint: group?.keyTaken?.constraint,
					taken: group?.keyTaken?.values.name,
					takenBy: group?.keyTaken?.takenBy.id,
					proposed: group?.keyTaken?.proposed.name,
					requiresDecision: group?.requiresDecision,
				}
			},
		)
		await expect(reported).resolves.toEqual({
			constraint: 'IEDKey',
			taken: testCase.expected.taken,
			takenBy: 'p2',
			proposed: testCase.expected.proposed,
			requiresDecision: testCase.expected.requiresDecision,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})
