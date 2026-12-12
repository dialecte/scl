import { findSpecificationMismatches } from './specification-satisfaction'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SpecificationMismatch } from './implementation-conflicts.types'
import type { BoundLogicalNode, SpecificationPair } from './specification-satisfaction.types'
import type { Scl } from '@/v2019C1/config'
import type { DataTypes } from '@/v2019C1/extensions/data-model/query/data-types.types'
import type { SclTest } from '@/v2019C1/test'

const BOUND_LN: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-bound' }
const OTHER_LN: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-other' }
const SPECIFICATION_LN: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-specification' }
const LNODE: Scl.Ref<'LNode'> = { tagName: 'LNode', id: 'lnode' }
const BOUND: BoundLogicalNode = {
	logicalNode: BOUND_LN,
	ied: { tagName: 'IED', id: 'ied' },
	iedName: 'IED1',
}

/**
 * The data types both sides read: a breaker type with `Pos` (`stVal`, `ctlModel`), one without `Pos`, one whose `Pos`
 * lacks `ctlModel`; a generic type with `Ind1` (`stVal`, `q`) and one whose `Ind1` lacks `stVal`; a harmonics type
 * with `HA` holding `phsAHar`; a specified type with `TrMod` and an `HA` holding `phsAHar` and `phsBHar`.
 */
const TYPES: DataTypes = {
	lnodeTypesById: new Map([
		['XCBR_T', [{ name: 'Pos', type: 'DPC_T' }]],
		['XCBR_WITHOUT_POS', [{ name: 'Beh', type: 'ENS_T' }]],
		['XCBR_POS_WITHOUT_CTL_MODEL', [{ name: 'Pos', type: 'DPC_WITHOUT_CTL_MODEL' }]],
		['GGIO_T', [{ name: 'Ind1', type: 'SPS_T' }]],
		['GGIO_IND1_WITHOUT_ST_VAL', [{ name: 'Ind1', type: 'SPS_WITHOUT_ST_VAL' }]],
		['MHAI_T', [{ name: 'HA', type: 'HWYE_T' }]],
		[
			'SPECIFIED_T',
			[
				{ name: 'TrMod', type: 'ENS_T' },
				{ name: 'HA', type: 'HWYE_SPECIFIED' },
			],
		],
	]),
	doTypesById: new Map([
		[
			'DPC_T',
			{
				subObjects: [],
				attributes: [
					{ name: 'stVal', bType: 'INT32' },
					{ name: 'ctlModel', bType: 'INT32' },
				],
			},
		],
		['DPC_WITHOUT_CTL_MODEL', { subObjects: [], attributes: [{ name: 'stVal', bType: 'INT32' }] }],
		['ENS_T', { subObjects: [], attributes: [{ name: 'stVal', bType: 'INT32' }] }],
		[
			'SPS_T',
			{
				subObjects: [],
				attributes: [
					{ name: 'stVal', bType: 'INT32' },
					{ name: 'q', bType: 'INT32' },
				],
			},
		],
		['SPS_WITHOUT_ST_VAL', { subObjects: [], attributes: [{ name: 'q', bType: 'INT32' }] }],
		['HWYE_T', { subObjects: [{ name: 'phsAHar', type: 'CMV_T' }], attributes: [] }],
		[
			'HWYE_SPECIFIED',
			{
				subObjects: [
					{ name: 'phsAHar', type: 'CMV_T' },
					{ name: 'phsBHar', type: 'CMV_T' },
				],
				attributes: [],
			},
		],
		['CMV_T', { subObjects: [], attributes: [{ name: 'q', bType: 'INT32' }] }],
	]),
	daTypesById: new Map(),
}

describe('findSpecificationMismatches', () => {
	type TestCase = SclTest.BaseTestCase & {
		pair: SpecificationPair
		/** The class and type of each logical node the pair reaches, by id, read in `TYPES`. */
		logicalNodes: Readonly<Record<string, { lnClass: string; lnType: string }>>
		expected: SpecificationMismatch[]
	}

	const testCases: Record<string, TestCase> = {
		'a DOS naming a data object the bound type lacks → data-missing on the DOS, the DAS below it not listed':
			{
				pair: {
					lnode: LNODE,
					bound: BOUND,
					data: [
						data({ id: 'dos-pos', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['Pos'] }),
						data({
							id: 'das-ctl-model',
							tagName: 'DAS',
							above: ['dos-pos'],
							logicalNode: BOUND_LN,
							dataPath: ['Pos', 'ctlModel'],
						}),
					],
				},
				logicalNodes: { 'ln-bound': { lnClass: 'XCBR', lnType: 'XCBR_WITHOUT_POS' } },
				expected: [
					{
						kind: 'data-missing',
						data: { tagName: 'DOS', id: 'dos-pos' },
						logicalNode: BOUND_LN,
						dataPath: ['Pos'],
					},
				],
			},
		'a DAS naming an attribute its data object type lacks, the data object present → data-missing on the DAS only':
			{
				pair: {
					lnode: LNODE,
					bound: BOUND,
					data: [
						data({ id: 'dos-pos', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['Pos'] }),
						data({
							id: 'das-ctl-model',
							tagName: 'DAS',
							above: ['dos-pos'],
							logicalNode: BOUND_LN,
							dataPath: ['Pos', 'ctlModel'],
						}),
					],
				},
				logicalNodes: { 'ln-bound': { lnClass: 'XCBR', lnType: 'XCBR_POS_WITHOUT_CTL_MODEL' } },
				expected: [
					{
						kind: 'data-missing',
						data: { tagName: 'DAS', id: 'das-ctl-model' },
						logicalNode: BOUND_LN,
						dataPath: ['Pos', 'ctlModel'],
					},
				],
			},
		'an SDS on a sub data object array element beside a DOS on a missing data object → only the DOS listed, the index ignored':
			{
				pair: {
					lnode: LNODE,
					bound: BOUND,
					data: [
						data({ id: 'dos-ha', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['HA'] }),
						data({
							id: 'sds-phs-a-har',
							tagName: 'SDS',
							above: ['dos-ha'],
							logicalNode: BOUND_LN,
							dataPath: ['HA', 'phsAHar(3)'],
						}),
						data({ id: 'dos-alm1', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['Alm1'] }),
					],
				},
				logicalNodes: { 'ln-bound': { lnClass: 'MHAI', lnType: 'MHAI_T' } },
				expected: [
					{
						kind: 'data-missing',
						data: { tagName: 'DOS', id: 'dos-alm1' },
						logicalNode: BOUND_LN,
						dataPath: ['Alm1'],
					},
				],
			},
		'a DAS reaching another logical node through the data object its DOS maps to, that type lacking the attribute → data-missing naming that logical node and the mapped path':
			{
				pair: {
					lnode: LNODE,
					data: [
						data({ id: 'dos-ena-opn', tagName: 'DOS' }),
						data({
							id: 'das-st-val',
							tagName: 'DAS',
							above: ['dos-ena-opn'],
							logicalNode: OTHER_LN,
							dataPath: ['Ind1', 'stVal'],
						}),
					],
				},
				logicalNodes: { 'ln-other': { lnClass: 'GGIO', lnType: 'GGIO_IND1_WITHOUT_ST_VAL' } },
				expected: [
					{
						kind: 'data-missing',
						data: { tagName: 'DAS', id: 'das-st-val' },
						logicalNode: OTHER_LN,
						dataPath: ['Ind1', 'stVal'],
					},
				],
			},
		'a DAS path going on past a leaf attribute → data-missing': {
			pair: {
				lnode: LNODE,
				bound: BOUND,
				data: [
					data({
						id: 'das-x',
						tagName: 'DAS',
						logicalNode: BOUND_LN,
						dataPath: ['Pos', 'stVal', 'x'],
					}),
				],
			},
			logicalNodes: { 'ln-bound': { lnClass: 'XCBR', lnType: 'XCBR_T' } },
			expected: [
				{
					kind: 'data-missing',
					data: { tagName: 'DAS', id: 'das-x' },
					logicalNode: BOUND_LN,
					dataPath: ['Pos', 'stVal', 'x'],
				},
			],
		},
		'the bound logical node naming a type the document lacks → every mapped path listed': {
			pair: {
				lnode: LNODE,
				bound: BOUND,
				data: [
					data({ id: 'dos-pos', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['Pos'] }),
					data({ id: 'dos-beh', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['Beh'] }),
				],
			},
			logicalNodes: { 'ln-bound': { lnClass: 'XCBR', lnType: 'XCBR_ABSENT' } },
			expected: [
				{
					kind: 'data-missing',
					data: { tagName: 'DOS', id: 'dos-pos' },
					logicalNode: BOUND_LN,
					dataPath: ['Pos'],
				},
				{
					kind: 'data-missing',
					data: { tagName: 'DOS', id: 'dos-beh' },
					logicalNode: BOUND_LN,
					dataPath: ['Beh'],
				},
			],
		},
		'a specified type of a specification logical node whose data object and sub data object the bound type lacks → one type-data-missing each, in the order of the specified type':
			{
				pair: {
					lnode: LNODE,
					bound: BOUND,
					specifiedType: { lnType: 'SPECIFIED_T', specifiedOn: SPECIFICATION_LN },
					data: [],
				},
				logicalNodes: { 'ln-bound': { lnClass: 'MHAI', lnType: 'MHAI_T' } },
				expected: [
					{
						kind: 'type-data-missing',
						lnType: 'SPECIFIED_T',
						specifiedOn: SPECIFICATION_LN,
						dataPath: ['TrMod'],
					},
					{
						kind: 'type-data-missing',
						lnType: 'SPECIFIED_T',
						specifiedOn: SPECIFICATION_LN,
						dataPath: ['HA', 'phsBHar'],
					},
				],
			},
		'a specified class other than the bound class, a missing data object and a missing specified data object → one of each kind, the class first, then the data, then the type':
			{
				pair: {
					lnode: LNODE,
					bound: BOUND,
					specifiedClass: 'XCBR',
					specifiedType: { lnType: 'SPECIFIED_T' },
					data: [data({ id: 'dos-pos', tagName: 'DOS', logicalNode: BOUND_LN, dataPath: ['Pos'] })],
				},
				logicalNodes: { 'ln-bound': { lnClass: 'MHAI', lnType: 'MHAI_T' } },
				expected: [
					{ kind: 'ln-class', specified: 'XCBR', implemented: 'MHAI' },
					{
						kind: 'data-missing',
						data: { tagName: 'DOS', id: 'dos-pos' },
						logicalNode: BOUND_LN,
						dataPath: ['Pos'],
					},
					{ kind: 'type-data-missing', lnType: 'SPECIFIED_T', dataPath: ['TrMod'] },
					{ kind: 'type-data-missing', lnType: 'SPECIFIED_T', dataPath: ['HA', 'phsBHar'] },
				],
			},
	}

	function act(testCase: TestCase) {
		const logicalNodes = new Map(
			Object.entries(testCase.logicalNodes).map(([id, side]) => [id, { ...side, types: TYPES }]),
		)
		expect(
			findSpecificationMismatches({ pair: testCase.pair, logicalNodes, specifiedTypes: TYPES }),
		).toEqual(testCase.expected)
	}

	runSclTestCases.generic(testCases, act)
})

/** A data record of the pair: what it maps to when a logical node is given, nothing implementing it otherwise. */
function data(params: {
	id: string
	tagName: 'DOS' | 'SDS' | 'DAS'
	above?: readonly string[]
	logicalNode?: Scl.Ref<'LN' | 'LN0'>
	dataPath?: readonly string[]
}): SpecificationPair['data'][number] {
	const { id, tagName, above = [], logicalNode, dataPath = [] } = params
	return {
		data: { tagName, id },
		above,
		...(logicalNode ? { mappedData: { logicalNode, dataPath } } : {}),
	}
}
