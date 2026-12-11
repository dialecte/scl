import projectS1UnboundMapping from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-s1-implementing-nothing-its-cilo1-lnode-mapping-a-do-into-s1.xml?raw'
import projectS1BoundMapping from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-s1-implementing-nothing-its-xcbr1-lnode-mapping-a-do-into-s1.xml?raw'
import projectOwnTypesSpecifiedOnS1 from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-s1-its-lnodes-of-an-own-type-specified-on-s1.xml?raw'
import projectWithS1 from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-s1-specifying-its-ptrc-lnodes.xml?raw'
import projectCilo1OwnDas from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-cilo1-lnode-mapping-a-do-to-ggio1-and-das-of-their-own-to-ggio2.xml?raw'
import projectCilo1DasFollowingDo from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-cilo1-lnode-mapping-a-do-whose-das-follow-it.xml?raw'
import projectMappingData from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'
import projectXcbrAlreadyWithoutPos from '../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-xcbr-type-already-without-pos.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ImplementationConflictsParams, ProjectImplementationConflicts } from './public'
import type { SclTest } from '@/v2019C1/test'

// The project as it stands: each LNode whose implementing logical node does not satisfy what it specifies, without
// groups. An LNode bound to a logical node of a real IED is checked whole; one on no IED for the data it maps to a real
// IED's logical node only; one bound to a specification IED's logical node not at all (that logical node is the
// specification).
describe('query.lifecycle.implementationConflicts - the LNodes of the project short of their specification', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		params: ImplementationConflictsParams
		expected: ProjectImplementationConflicts
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the project XCBR type without Pos, the XCBR1 LNode naming DOS Pos → listed without groupIds': {
			// the DAS ctlModel below DOS Pos is not listed: one mismatch per record, at the topmost failing one
			sourceXml: projectXcbrAlreadyWithoutPos,
			params: {},
			expected: {
				specifications: [
					{
						lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
						logicalNode: { tagName: 'LN', id: 'ln-xcbr1' },
						ied: 'Q1_P3',
						mismatches: [
							{
								kind: 'data-missing',
								data: { tagName: 'DOS', id: 'dos-pos' },
								logicalNode: { tagName: 'LN', id: 'ln-xcbr1' },
								dataPath: ['Pos'],
							},
						],
					},
				],
			},
		},
		'MHAI1 whose DOS HA holds the SDS phsAHar with ix 3, its type holding phsAHar as an array of sub data objects, limited to Q1_P3 → nothing listed, the index ignored':
			{
				// every LNode Q1_P3 implements is satisfied: XCBR1, GGIO1 (through GGIO2's Ind1), MHAI1, CILO1's DAS
				sourceXml: projectMappingData,
				params: { iedRef: { tagName: 'IED', id: 'q1-p3' } },
				expected: { specifications: [] },
			},
		'RREC1 on no IED with no data mapped, the other LNodes satisfied → nothing listed': {
			// RREC1 is implemented neither whole nor by its data (its DOS BlkRec resolves to no logical node): not checked
			sourceXml: projectMappingData,
			params: {},
			expected: { specifications: [] },
		},
		'limited to SUB1, an IED implementing no LNode → specifications empty': {
			// SUB1 holds LLN0 only
			sourceXml: projectMappingData,
			params: { iedRef: { tagName: 'IED', id: 'sub1' } },
			expected: { specifications: [] },
		},
		'given a ref naming no IED of the document → specifications empty, no error': {
			// as boundIeds answers a scope it does not find
			sourceXml: projectMappingData,
			params: { iedRef: { tagName: 'IED', id: 'no-such-ied' } },
			expected: { specifications: [] },
		},
		'CILO1 on no IED, its DOS EnaOpn mapped to GGIO2 Ind1 holding the DAS stVal and mag mapped through it, the Ind1 type without mag → data-missing for the DAS mag':
			{
				// a DAS with no mapping of its own is named under the data object its DOS maps: GGIO2's Ind1.mag
				sourceXml: projectCilo1DasFollowingDo,
				params: {},
				expected: {
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-cilo1' },
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-mag' },
									logicalNode: { tagName: 'LN', id: 'ln-ggio2' },
									dataPath: ['Ind1', 'mag'],
								},
							],
						},
					],
				},
			},
		'XCBR1 bound to Q1_P3, its DOS Loc mapped to the specification IED S1 XCBR1 whose type lacks Loc, limited to S1 → specifications empty':
			{
				// S1 implements nothing: the data mapped into it is not checked, and the LNode does not reach S1
				sourceXml: projectS1BoundMapping,
				params: { iedRef: { tagName: 'IED', id: 's1' } },
				expected: { specifications: [] },
			},
		'XCBR1 bound to Q1_P3, its DOS Loc mapped to the specification IED S1 XCBR1 whose type lacks Loc → nothing listed':
			{
				// a specification IED's logical node implements no data, whoever maps into it
				sourceXml: projectS1BoundMapping,
				params: {},
				expected: { specifications: [] },
			},
		'CILO1 on no IED, its DOS EnaOpn mapped to the specification IED S1 XCBR1 Loc holding a DAS stVal mapped through it → nothing listed':
			{
				// neither the DOS nor the DAS following it is implemented in a real IED
				sourceXml: projectS1UnboundMapping,
				params: {},
				expected: { specifications: [] },
			},
		'CILO1 on no IED, its DOS EnaOpn mapped to GGIO1 Ind missing, its DAS zz mapped on its own to GGIO2 Ind1.zz missing → the DOS and the DAS zz, not the DAS q following the DOS':
			{
				// a DAS mapped on its own is not named under the DOS above it: its own mapping is checked; stVal is in GGIO2
				sourceXml: projectCilo1OwnDas,
				params: {},
				expected: {
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-cilo1' },
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DOS', id: 'dos-ena-opn' },
									logicalNode: { tagName: 'LN', id: 'ln-ggio1' },
									dataPath: ['Ind'],
								},
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-zz' },
									logicalNode: { tagName: 'LN', id: 'ln-ggio2' },
									dataPath: ['Ind1', 'zz'],
								},
							],
						},
					],
				},
			},
		'XCBR1 of an own type the document holds and specified on S1 XCBR1, GGIO1 of an own type the document lacks and specified on S1 GGIO1 → the own type for XCBR1, the S1 type for GGIO1':
			{
				// the LNode's own type comes first; the specification IED's only when the document lacks the own one
				sourceXml: projectOwnTypesSpecifiedOnS1,
				params: {},
				expected: {
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: { tagName: 'LN', id: 'ln-xcbr1' },
							ied: 'Q1_P3',
							mismatches: [{ kind: 'type-data-missing', lnType: 'SPEC_XCBR', dataPath: ['Loc'] }],
						},
						{
							lnode: { tagName: 'LNode', id: 'lnode-ggio1' },
							logicalNode: { tagName: 'LN', id: 'ln-ggio1' },
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'type-data-missing',
									lnType: 'S1_GGIO',
									specifiedOn: { tagName: 'LN', id: 's1-ggio1' },
									dataPath: ['Ind9'],
								},
							],
						},
					],
				},
			},
		'CSWI1 bound to the specification IED S1 logical node, PTRC1 and PTRC2 satisfied → nothing listed':
			{
				// a specification IED's logical node is the specification, not an implementation
				sourceXml: projectWithS1,
				params: {},
				expected: { specifications: [] },
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		await expect(source.query.lifecycle.implementationConflicts(testCase.params)).resolves.toEqual(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
