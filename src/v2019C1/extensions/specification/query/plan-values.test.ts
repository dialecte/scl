import valuesXml from '../transaction/fixtures/build-values/values.xml?raw'
import { planValues } from './plan-values'

import { describe, expect } from 'vitest'

import { readDataTypeRecords } from '@/v2019C1/extensions/data-model/query/read-data-type-records'
import { runSclTestCases } from '@/v2019C1/test/hydrated-test'

import type { HeldValue, SpecifiedValue } from '../build/build-input.types'
import type { IedValuePlan, PlannedLogicalNode, ValueLeftOut } from '../transaction/build-ied.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

const LNODE: Scl.Ref<'LNode'> = { tagName: 'LNode', id: 'lnode' }
const DAS: Scl.Ref<'DAS'> = { tagName: 'DAS', id: 'das' }
const DAS_ELSEWHERE: Scl.Ref<'DAS'> = { tagName: 'DAS', id: 'das-elsewhere' }
const DAI: Scl.Ref<'DAI'> = { tagName: 'DAI', id: 'dai' }
const LOGICAL_NODE: PlannedLogicalNode = {
	lnode: LNODE,
	lDeviceInst: 'LD0',
	kind: 'LN',
	identity: { prefix: '', lnClass: 'XCBR', inst: '1' },
	lnType: 'PTOC_T',
	existing: { tagName: 'LN', id: 'ln' },
}
/** The data attribute `general` (fc `ST`) of the data object `Op`, in the logical node type `PTOC_T` of the fixture. */
const PATH = { doi: 'Op', sdi: [], dai: { name: 'general' } }
const PATH_NOT_IN_TYPE = { doi: 'Op', sdi: [], dai: { name: 'missing' } }

type Case = SclTest.BaseXmlTestCase & {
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
	const testCases: SclTest.TestCases<Case> = {
		'a valKind the schema refuses (dropped by the read) → planned without it, valImport and Vals kept, listed as value-kind-invalid':
			{
				// PTOC_T: the data object Op holds the data attribute general (fc ST)
				sourceXml: valuesXml,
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
		'a valid valKind → planned with it, nothing listed': {
			// PTOC_T: the data object Op holds the data attribute general (fc ST)
			sourceXml: valuesXml,
			specified: [{ das: DAS, path: PATH, vals: [{ value: 'on' }], valKind: 'RO' }],
			values: [{ lnode: LNODE, das: DAS, path: PATH, vals: [{ value: 'on' }], valKind: 'RO' }],
			valuesLeftOut: [],
		},
		'a dropped valKind on a value the type does not hold → listed once, as path-not-in-type': {
			// PTOC_T: the data object Op holds the data attribute general (fc ST)
			sourceXml: valuesXml,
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
		'a dropped valKind on a value whose functional constraint is excluded → listed once, as functional-constraint':
			{
				// PTOC_T: the data object Op holds the data attribute general (fc ST)
				sourceXml: valuesXml,
				specified: [{ das: DAS, path: PATH, vals: [{ value: 'on' }], valKindDropped: true }],
				excludeFunctionalConstraints: ['ST'],
				values: [],
				valuesLeftOut: [{ das: DAS, reason: 'functional-constraint' }],
			},
		'a dropped valKind, the held DAI already holding the value as specified → nothing planned, still listed':
			{
				// PTOC_T: the data object Op holds the data attribute general (fc ST)
				sourceXml: valuesXml,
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
		'a dropped valKind, the held DAI holding a valid valKind RO and the same value → nothing planned, still listed':
			{
				// PTOC_T: the data object Op holds the data attribute general (fc ST)
				sourceXml: valuesXml,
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
				values: [],
				valuesLeftOut: [{ das: DAS, reason: 'value-kind-invalid' }],
			},
		'a dropped valKind, the held DAI holding a valid valKind RO and another value → replaced, keeping its valKind, listed as value-kind-invalid':
			{
				// PTOC_T: the data object Op holds the data attribute general (fc ST)
				sourceXml: valuesXml,
				specified: [
					{
						das: DAS,
						path: PATH,
						vals: [{ value: 'off' }],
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
						vals: [{ value: 'off' }],
						valImport: 'true',
						existing: DAI,
						keepsValKind: true,
					},
				],
				valuesLeftOut: [{ das: DAS, reason: 'value-kind-invalid' }],
			},
		'a held DAI with a valKind outside the schema, the specification naming none → its value is replaced, as before':
			{
				// PTOC_T: the data object Op holds the data attribute general (fc ST)
				sourceXml: valuesXml,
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
	}

	runSclTestCases.withoutExport<Case>({
		testCases,
		act: async ({ source, testCase }) => {
			const { specified, held, excludeFunctionalConstraints, values, valuesLeftOut } = testCase
			const target = await readDataTypeRecords({ query: source.query, lnTypes: ['PTOC_T'] })
			const planned = planValues({
				logicalNodes: [LOGICAL_NODE],
				specifiedValues: new Map([[LNODE.id, specified]]),
				heldValues: new Map([['ln', held ?? []]]),
				valueTypes: { target },
				contextTypeIds: new Set(),
				excludeFunctionalConstraints: excludeFunctionalConstraints ?? [],
			})

			expect(planned.values).toStrictEqual(values)
			expect(planned.valuesLeftOut).toStrictEqual(valuesLeftOut)
		},
	})
})
