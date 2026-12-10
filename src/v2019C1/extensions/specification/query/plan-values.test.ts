import { planValues } from './plan-values'

import { describe, expect, it } from 'vitest'

import { createSclTestRecord } from '@/v2019C1/test'

import type { HeldValue, SpecifiedValue } from '../build/build-input.types'
import type { IedValuePlan, PlannedLogicalNode, ValueLeftOut } from '../transaction/build-ied.types'
import type { PlanValuesParams } from './plan-values.types'
import type { Scl } from '@/v2019C1/config'

const LNODE: Scl.Ref<'LNode'> = { tagName: 'LNode', id: 'lnode' }
const DAS: Scl.Ref<'DAS'> = { tagName: 'DAS', id: 'das' }
const DAS_ELSEWHERE: Scl.Ref<'DAS'> = { tagName: 'DAS', id: 'das-elsewhere' }
const DAI: Scl.Ref<'DAI'> = { tagName: 'DAI', id: 'dai' }
const LOGICAL_NODE: PlannedLogicalNode = {
	lnode: LNODE,
	lDeviceInst: 'LD0',
	kind: 'LN',
	identity: { prefix: '', lnClass: 'XCBR', inst: '1' },
	lnType: 'lnt',
}
const PATH = { doi: 'Pos', sdi: [], dai: { name: 'stVal' } }
const PATH_NOT_IN_TYPE = { doi: 'Pos', sdi: [], dai: { name: 'missing' } }

/** The data types of a logical node type `lnt` holding the data object `Pos`, whose type holds `stVal` (fc `ST`). */
function dataTypes(): NonNullable<PlanValuesParams['valueTypes']['target']> {
	function tracked(record: Parameters<typeof createSclTestRecord>[0]['record']) {
		return createSclTestRecord({ type: 'tracked', record })
	}
	const lnodeType = tracked({
		tagName: 'LNodeType',
		id: 'lnt',
		parent: { tagName: 'DataTypeTemplates', id: 'templates' },
		attributes: { id: 'lnt', lnClass: 'XCBR' },
		children: [{ tagName: 'DO', id: 'do' }],
	})
	const dataObject = tracked({
		tagName: 'DO',
		id: 'do',
		parent: { tagName: 'LNodeType', id: 'lnt' },
		attributes: { name: 'Pos', type: 'dot' },
	})
	const dataObjectType = tracked({
		tagName: 'DOType',
		id: 'dot',
		parent: { tagName: 'DataTypeTemplates', id: 'templates' },
		attributes: { id: 'dot', cdc: 'DPC' },
		children: [{ tagName: 'DA', id: 'da' }],
	})
	const dataAttribute = tracked({
		tagName: 'DA',
		id: 'da',
		parent: { tagName: 'DOType', id: 'dot' },
		attributes: { name: 'stVal', fc: 'ST', bType: 'Dbpos' },
	})
	return {
		typesByTag: new Map([
			['LNodeType', new Map([['lnt', lnodeType]])],
			['DOType', new Map([['dot', dataObjectType]])],
		]),
		membersOf: new Set(['lnt', 'dot']),
		membersById: new Map([
			['do', dataObject],
			['da', dataAttribute],
		]),
	}
}

type Case = {
	specified: SpecifiedValue[]
	held?: HeldValue[]
	excludeFunctionalConstraints?: string[]
	values: IedValuePlan[]
	valuesLeftOut: ValueLeftOut[]
}

const HELD_OP: HeldValue = {
	dai: DAI,
	doi: { tagName: 'DOI', id: 'doi' },
	path: PATH,
	vals: [{ value: 'on' }],
	valImport: 'true',
}

describe('planValues - the valKind a specification names', () => {
	it.each<[string, Case]>([
		[
			'a valKind the schema refuses (dropped by the read) → planned without it, valImport and Vals kept, listed as value-kind-invalid',
			{
				specified: [
					{
						das: DAS,
						path: PATH,
						vals: [{ value: 'on' }],
						valKindDropped: true,
						valImport: 'true',
					},
				],
				values: [
					{ lnode: LNODE, das: DAS, path: PATH, vals: [{ value: 'on' }], valImport: 'true' },
				],
				valuesLeftOut: [{ das: DAS, reason: 'value-kind-invalid' }],
			},
		],
		[
			'a valid valKind → planned with it, nothing listed',
			{
				specified: [{ das: DAS, path: PATH, vals: [{ value: 'on' }], valKind: 'RO' }],
				values: [{ lnode: LNODE, das: DAS, path: PATH, vals: [{ value: 'on' }], valKind: 'RO' }],
				valuesLeftOut: [],
			},
		],
		[
			'a dropped valKind on a value the type does not hold → listed once, as path-not-in-type',
			{
				specified: [
					{
						das: DAS_ELSEWHERE,
						path: PATH_NOT_IN_TYPE,
						vals: [{ value: 'on' }],
						valKindDropped: true,
					},
				],
				values: [],
				valuesLeftOut: [{ das: DAS_ELSEWHERE, reason: 'path-not-in-type' }],
			},
		],
		[
			'a dropped valKind on a value whose functional constraint is excluded → listed once, as functional-constraint',
			{
				specified: [{ das: DAS, path: PATH, vals: [{ value: 'on' }], valKindDropped: true }],
				excludeFunctionalConstraints: ['ST'],
				values: [],
				valuesLeftOut: [{ das: DAS, reason: 'functional-constraint' }],
			},
		],
		[
			'a dropped valKind, the held DAI already holding the value as specified → nothing planned, still listed',
			{
				specified: [
					{
						das: DAS,
						path: PATH,
						vals: [{ value: 'on' }],
						valKindDropped: true,
						valImport: 'true',
					},
				],
				held: [HELD_OP],
				values: [],
				valuesLeftOut: [{ das: DAS, reason: 'value-kind-invalid' }],
			},
		],
		[
			'a dropped valKind, the held DAI holding a valid valKind RO → the held value is replaced without it, listed as value-kind-invalid',
			{
				specified: [
					{
						das: DAS,
						path: PATH,
						vals: [{ value: 'on' }],
						valKindDropped: true,
						valImport: 'true',
					},
				],
				held: [{ ...HELD_OP, valKind: 'RO' }],
				values: [
					{
						lnode: LNODE,
						das: DAS,
						path: PATH,
						vals: [{ value: 'on' }],
						valImport: 'true',
						existing: DAI,
					},
				],
				valuesLeftOut: [{ das: DAS, reason: 'value-kind-invalid' }],
			},
		],
		[
			'a held DAI with a valKind outside the schema, the specification naming none → its value is replaced, as before',
			{
				specified: [{ das: DAS, path: PATH, vals: [{ value: 'on' }], valImport: 'true' }],
				held: [{ ...HELD_OP, valKind: 'other' }],
				values: [
					{
						lnode: LNODE,
						das: DAS,
						path: PATH,
						vals: [{ value: 'on' }],
						valImport: 'true',
						existing: DAI,
					},
				],
				valuesLeftOut: [],
			},
		],
	])('%s', (_name, { specified, held, excludeFunctionalConstraints, values, valuesLeftOut }) => {
		const logicalNode: PlannedLogicalNode = held
			? { ...LOGICAL_NODE, existing: { tagName: 'LN', id: 'ln' } }
			: LOGICAL_NODE
		const planned = planValues({
			logicalNodes: [logicalNode],
			specifiedValues: new Map([[LNODE.id, specified]]),
			heldValues: new Map([['ln', held ?? []]]),
			valueTypes: { target: dataTypes() },
			contextTypeIds: new Set(),
			excludeFunctionalConstraints: excludeFunctionalConstraints ?? [],
		})

		expect(planned.values).toStrictEqual(values)
		expect(planned.valuesLeftOut).toStrictEqual(valuesLeftOut)
	})
})
