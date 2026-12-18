import { ref, reportCopy } from './copy-helpers'
import subFunctionXml from './fixtures/a-subfunction-to-copy.xml?raw'
import {
	applyCopyOnSource,
	describeKeysTaken,
	describeRefusals,
	describeReport,
	expectReported,
	refusalOf,
	toAnchor,
} from './subfunction-copy-helpers'
import {
	COPIED_UUIDS,
	COPY_IN_B2,
	COPY_IN_F2,
	F1,
	F2,
	F5,
	F7,
	ROLE_R2,
	SF4,
} from './subfunction-copy.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase, CopyParams } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

// A copied SubFunction is placed as the tag the definition admits under its parent, every element a uuid of its own.
describe('fsd copy of a SubFunction - the copy written', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; decide?: CopyParams['decide'] }

	const testCases: SclTest.TestCases<CopiedCase> = {
		'SF1 to F2 → a SubFunction of F2, every uuid its own, lineage (templateUuid only) as copied, the original kept':
			{
				sourceXml: subFunctionXml,
				copy: toAnchor(F2),
				expectedQueries: [
					`${COPY_IN_F2}[@templateUuid="tsf1"]/default:LNode[@lnClass="XCBR"]`,
					`${COPY_IN_F2}/default:SubFunction[@name="SF2"]/default:LNode[@lnClass="CSWI"]`,
					'//default:Function[@uuid="f1"]/default:SubFunction[@uuid="sf1"]',
				],
				unexpectedQueries: [
					'//default:Function[@uuid="f2"]/default:Function',
					...COPIED_UUIDS.map((uuid) => `//default:Function[@uuid="f2"]//*[@uuid="${uuid}"]`),
				],
			},
		// B2 holds no function named SF1 and admits no SubFunction
		'SF1 to B2 → a Function of B2 (retagged), its LNode, equipment and nested SubFunction kept': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('Bay', 'b2')),
			expectedQueries: [
				`${COPY_IN_B2}[@templateUuid="tsf1"]/default:LNode[@lnClass="XCBR"]`,
				`${COPY_IN_B2}/default:GeneralEquipment[@name="GE1"]`,
				`${COPY_IN_B2}/default:ConductingEquipment[@name="QA1"]`,
				`${COPY_IN_B2}/default:SubFunction[@name="SF2"]/default:LNode[@lnClass="CSWI"]`,
			],
			unexpectedQueries: [
				'//default:Bay[@name="B2"]/default:SubFunction',
				`${COPY_IN_B2}//default:Function`,
				...COPIED_UUIDS.map((uuid) => `//default:Bay[@name="B2"]//*[@uuid="${uuid}"]`),
			],
		},
		// Function holds SubFunction before the equipment; SubFunction holds it after: the retag keeps the order valid
		'SF1 to B2 → the nested SubFunction placed before the equipment, as a Function holds them': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('Bay', 'b2')),
			expectedQueries: [
				`${COPY_IN_B2}/default:SubFunction[@name="SF2"][following-sibling::default:GeneralEquipment]`,
			],
			unexpectedQueries: [
				`${COPY_IN_B2}/default:GeneralEquipment/following-sibling::default:SubFunction`,
			],
		},
		// the other direction, already written for a Function root: guard
		'F7 to F2 → a SubFunction of F2, its nested SubFunction placed after the equipment, as a SubFunction holds them':
			{
				sourceXml: subFunctionXml,
				copy: { verb: 'fsd', ref: F7, anchor: F2 },
				expectedQueries: [
					'//default:Function[@uuid="f2"]/default:SubFunction[@name="F7"]/default:GeneralEquipment[following-sibling::default:SubFunction]',
				],
				unexpectedQueries: [
					'//default:Function[@uuid="f2"]/default:SubFunction[@name="F7"]/default:SubFunction/following-sibling::default:GeneralEquipment',
				],
			},
		'SF1 to SF3 → a SubFunction of SF3': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('SubFunction', 'sf3')),
			expectedQueries: [
				'//default:SubFunction[@uuid="sf3"]/default:SubFunction[@name="SF1"][@templateUuid="tsf1"]',
			],
		},
		'SF1 to the Substation → a Function of S1': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('Substation', 's1')),
			expectedQueries: [
				'//default:Substation[@name="S1"]/default:Function[@name="SF1"][@templateUuid="tsf1"]',
			],
			unexpectedQueries: ['//default:Substation[@name="S1"]/default:SubFunction'],
		},
		'SF1 to the VoltageLevel → a Function of VL1': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('VoltageLevel', 'vl1')),
			expectedQueries: [
				'//default:VoltageLevel[@name="VL1"]/default:Function[@name="SF1"][@templateUuid="tsf1"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="VL1"]/default:SubFunction'],
		},
		// F1 holds SF1: the copy under its own parent is numbered
		'SF1 beside itself in F1 → the copy numbered SF1_1, the original kept as SF1': {
			sourceXml: subFunctionXml,
			copy: toAnchor(F1),
			expectedQueries: [
				'//default:Function[@uuid="f1"]/default:SubFunction[@name="SF1_1"]',
				'//default:Function[@uuid="f1"]/default:SubFunction[@name="SF1"][@uuid="sf1"]',
			],
		},
		// the committed SF1 is copied: the copy under SF2 holds SF2 once, not itself again
		'SF1 under its own SF2 → one copy of SF1 as it is committed, a subfunction of SF2': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('SubFunction', 'sf2')),
			expectedQueries: [
				'//default:SubFunction[@uuid="sf1"]/default:SubFunction[@uuid="sf2"]/default:SubFunction[@name="SF1"]/default:SubFunction[@name="SF2"]',
			],
			unexpectedQueries: [
				'//default:SubFunction[@uuid="sf2"]/default:SubFunction[@name="SF1"]//default:SubFunction[@name="SF1"]',
			],
		},
		// F5 holds a SubFunction named SF1 (sf1b): a name a sibling holds is numbered
		'SF1 to F5 → numbered SF1_1 beside the SF1 of F5': {
			sourceXml: subFunctionXml,
			copy: toAnchor(F5),
			expectedQueries: [
				'//default:Function[@uuid="f5"]/default:SubFunction[@name="SF1_1"]',
				'//default:Function[@uuid="f5"]/default:SubFunction[@name="SF1"][@uuid="sf1b"]',
			],
		},
		// B3 holds a Function named SF1 (f6): the copy is a Function there, judged against it
		'SF1 to B3 → a Function numbered SF1_1 beside the Function SF1 of B3': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('Bay', 'b3')),
			expectedQueries: [
				'//default:Bay[@name="B3"]/default:Function[@name="SF1_1"][@templateUuid="tsf1"]',
				'//default:Bay[@name="B3"]/default:Function[@name="SF1"][@uuid="f6"]',
			],
		},
		// ln-a's Block input names F2's CSWI1; the behaviour output names ln-a
		'SF1 to B2 → its Block input still names F2 as written, its output naming the copied LNode': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('Bay', 'b2')),
			expectedQueries: [
				`${COPY_IN_B2}//v2019C1:SourceRef[@input="Block"][@sourceLNodeUuid="ln-f2"][@source="S1/VL1/B2/F2/CSWI1.Pos"]`,
				`${COPY_IN_B2}//v2019C1:OutputVar[@varName="pos"][@lnodeUuid = ${COPY_IN_B2}/default:LNode[@lnClass="XCBR"]/@uuid]`,
			],
			unexpectedQueries: [`${COPY_IN_B2}//v2019C1:OutputVar[@lnodeUuid="ln-a"]`],
		},
	}

	function act({ testCase, source }: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		return applyCopyOnSource({ source, copy: testCase.copy, decide: testCase.decide })
	}

	runSclTestCases.withExport({ testCases, act })
})

// The roles and categories naming the copied SubFunction (or one it holds) are joined once; one naming only its Function is not.
describe('fsd copy of a SubFunction - the roles and categories it joins', () => {
	type JoinedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; resolution?: Resolution }

	const testCases: SclTest.TestCases<JoinedCase> = {
		// R2 allocates SF1 (r2-sf1), C2 classifies it (c2-sf1); R and C1 name F1 only
		'SF1 to F2 → R2 allocates the copy by its path, C2 classifies it; R and C1 (naming F1 only) unchanged':
			{
				sourceXml: subFunctionXml,
				copy: toAnchor(F2),
				expectedQueries: [
					`${ROLE_R2}/v2019C1:FunctionRef[@function="S1/VL1/B2/F2/SF1"][@functionUuid = ${COPY_IN_F2}/@uuid]`,
					`${ROLE_R2}/v2019C1:FunctionRef[@function="S1/VL1/B1/F1/SF1"][@functionUuid="sf1"]`,
					`//v2019C1:FunctionCategory[@uuid="c2"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/F2/SF1"][@functionUuid = ${COPY_IN_F2}/@uuid]`,
					// C3 classifies SF2, below the root: the copy of SF2 joins it
					`//v2019C1:FunctionCategory[@uuid="c3"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/F2/SF1/SF2"][@functionUuid = ${COPY_IN_F2}/default:SubFunction[@name="SF2"]/@uuid]`,
				],
				unexpectedQueries: [
					`${ROLE_R2}/v2019C1:FunctionRef[3]`,
					'//v2019C1:AllocationRole[@uuid="r"]/v2019C1:FunctionRef[2]',
					'//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[2]',
					'(//v2019C1:AllocationRole)[4]',
					'(//v2019C1:FunctionCategory)[4]',
				],
			},
		// a SubFunction placed as a Function: the path loses a level
		'SF1 to B2 → R2 and C2 name the copy as a Function, by the path S1/VL1/B2/SF1': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('Bay', 'b2')),
			expectedQueries: [
				`${ROLE_R2}/v2019C1:FunctionRef[@function="S1/VL1/B2/SF1"][@functionUuid = ${COPY_IN_B2}/@uuid]`,
				`//v2019C1:FunctionCategory[@uuid="c2"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/SF1"][@functionUuid = ${COPY_IN_B2}/@uuid]`,
				`//v2019C1:FunctionCategory[@uuid="c3"]/v2019C1:FunctionCatRef[@function="S1/VL1/B2/SF1/SF2"][@functionUuid = ${COPY_IN_B2}/default:SubFunction[@name="SF2"]/@uuid]`,
			],
			unexpectedQueries: [`${ROLE_R2}/v2019C1:FunctionRef[3]`],
		},
		// B2 lands outside B1, which holds R2: the role is the consumer's to choose; it chose R3
		'SF1 to F2, R2 mapped onto R3 of B2 → R3 allocates the copy, R2 unchanged': {
			sourceXml: subFunctionXml,
			copy: toAnchor(F2),
			resolution: { mappings: new Map([['r2', { existing: ref('AllocationRole', 'r3') }]]) },
			expectedQueries: [
				`//v2019C1:AllocationRole[@uuid="r3"]/v2019C1:FunctionRef[@function="S1/VL1/B2/F2/SF1"][@functionUuid = ${COPY_IN_F2}/@uuid]`,
			],
			unexpectedQueries: [`${ROLE_R2}/v2019C1:FunctionRef[2]`],
		},
		// inside B1 which holds R2: the copy beside itself in F1
		'SF1 to F1 → R2 allocates SF1_1 by its path': {
			sourceXml: subFunctionXml,
			copy: toAnchor(F1),
			expectedQueries: [
				`${ROLE_R2}/v2019C1:FunctionRef[@function="S1/VL1/B1/F1/SF1_1"][@functionUuid = //default:Function[@uuid="f1"]/default:SubFunction[@name="SF1_1"]/@uuid]`,
			],
			unexpectedQueries: [`${ROLE_R2}/v2019C1:FunctionRef[3]`],
		},
	}

	function act({ testCase, source }: SclTest.ActParams<JoinedCase>): Promise<SclTest.ActResult> {
		return applyCopyOnSource({ source, copy: testCase.copy, resolution: testCase.resolution })
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report lists the copy as a first placement with the shared rows of what names it; inside the level holding one, a row is locked.
describe('fsd copy of a SubFunction - the report', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; groups: string[]; rows: string[] }

	const testCases: SclTest.TestCases<ReportedCase> = {
		'SF1 to F2 → one added group for sf1; R2 and C2 open rows (outside B1), no row for R, C1, no decision needed':
			{
				sourceXml: subFunctionXml,
				copy: toAnchor(F2),
				groups: ['added sf1 as SubFunction'],
				rows: [
					'AllocationRole r2 → r2 open',
					'FunctionCategory c2 → c2 open',
					'FunctionCategory c3 → c3 open',
				],
			},
		'SF1 to F1 → R2 and C2 locked on the source elements (the copy lands inside B1)': {
			sourceXml: subFunctionXml,
			copy: toAnchor(F1),
			groups: ['added sf1 as SubFunction'],
			rows: [
				'AllocationRole r2 → r2 locked',
				'FunctionCategory c2 → c2 locked',
				'FunctionCategory c3 → c3 locked',
			],
		},
		// the report lists the source tag of the root, as it does for a function placed under another (M2): both directions
		'SF1 to B2 → the group of sf1 listed with the tag of the source element, a SubFunction, though it lands as a Function':
			{
				sourceXml: subFunctionXml,
				copy: toAnchor(ref('Bay', 'b2')),
				groups: ['added sf1 as SubFunction'],
				rows: [
					'AllocationRole r2 → r2 open',
					'FunctionCategory c2 → c2 open',
					'FunctionCategory c3 → c3 open',
				],
			},
		'F7 to F2 → the group of f7 listed with the tag of the source element, a Function, though it lands as a SubFunction':
			{
				sourceXml: subFunctionXml,
				copy: { verb: 'fsd', ref: F7, anchor: F2 },
				groups: ['added f7 as Function'],
				rows: [],
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
		const report = await expectReported(reportCopy({ document: source, copy: testCase.copy }))
		expect(describeReport(report)).toEqual({ groups: testCase.groups, rows: testCase.rows })
		expect(report.needsDecisions).toBe(false)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A parent the definition lets neither tag sit under, a locked row chosen otherwise, a role created: refused before anything is written.
describe('fsd copy of a SubFunction - refused', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		resolution?: Resolution
		expected: string
	}

	const testCases: SclTest.TestCases<RefusedCase> = {
		// ln-b is an LNode of SF2
		'SF1 under the LNode ln-b → INVALID_PARENT_CHILD, nothing written': {
			sourceXml: subFunctionXml,
			copy: toAnchor(ref('LNode', 'ln-b')),
			expected: 'INVALID_PARENT_CHILD',
			unexpectedQueries: [
				'//default:LNode/default:Function',
				'//default:LNode/default:SubFunction',
			],
		},
		// SF4's behaviour input names the LNode of F2, which B2 holds: copied to B2 it keeps pointing at the original
		'SF4 (an input naming an LNode of F2) to B2 → REFERENCE_INCOHERENT, nothing written': {
			sourceXml: subFunctionXml,
			copy: { verb: 'fsd', ref: SF4, anchor: ref('Bay', 'b2') },
			expected: 'REFERENCE_INCOHERENT',
			unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@name="SF4"]'],
		},
		// the copy lands inside B1, which holds R2: its row is locked
		'SF1 to F1, R2 mapped onto R3 → MAPPING_CHOICE_LOCKED, nothing written': {
			sourceXml: subFunctionXml,
			copy: toAnchor(F1),
			resolution: { mappings: new Map([['r2', { existing: ref('AllocationRole', 'r3') }]]) },
			expected: 'MAPPING_CHOICE_LOCKED',
			unexpectedQueries: ['//default:Function[@uuid="f1"]/default:SubFunction[@name="SF1_1"]'],
		},
	}

	function act({ testCase, source }: SclTest.ActParams<RefusedCase>): Promise<SclTest.ActResult> {
		return applyCopyOnSource({
			source,
			copy: testCase.copy,
			resolution: testCase.resolution,
			expected: testCase.expected,
		})
	}

	runSclTestCases.withExport({ testCases, act })
})

// The refusals of the commit are listed by the report before anything is written, by the source element, for a SubFunction root.
describe('fsd copy of a SubFunction - the refusals of its commit, reported', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'SF4 to B2 → the input out of reach listed by its source element': {
			sourceXml: subFunctionXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const report = await expectReported(
			reportCopy({
				document: source,
				copy: { verb: 'fsd', ref: SF4, anchor: ref('Bay', 'b2') },
			}),
		)
		const listed = describeRefusals(report)
		expect(listed).toEqual(['SCL4004 out-of-scope InputVar#sf4-in lnodeUuid'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The name a sibling holds where the copy lands is numbered, as for a function.
describe('fsd copy of a SubFunction - the key taken, reported', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// B3 holds a Function named SF1
		'SF1 to B3 → its name taken by the Function SF1 (f6), SF1_1 proposed': {
			sourceXml: subFunctionXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const report = await expectReported(
			reportCopy({ document: source, copy: toAnchor(ref('Bay', 'b3')) }),
		)
		const taken = describeKeysTaken(report)
		expect(taken).toEqual(['uniqueChildNameInBay Function f6 → {"name":"SF1_1"}'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A copied SubFunction joins the roles allocating it, it creates none: a choice creating one is refused with its meta.
describe('fsd copy of a SubFunction - a role created, refused', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'SF1 to F2, R2 chosen created → OPTION_NOT_AVAILABLE { mappings, create, r2 }': {
			sourceXml: subFunctionXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const resolution: Resolution = { mappings: new Map([['r2', { create: {} }]]) }
		const refused = refusalOf(reportCopy({ document: source, copy: toAnchor(F2), resolution }))
		await expect(refused).resolves.toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'mappings', value: 'create', sourceId: 'r2', reason: 'copy-not-offered' },
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})
