import { resolveSsdScope } from './resolve-ssd-scope'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SsdScopeParent, SsdScopeUnit } from './resolve-ssd-scope.types'
import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type Unclear = { parent: SsdScopeParent; named: SsdScopeUnit[]; template: SsdScopeUnit }

type TestCase = SclTest.BaseXmlTestCase & {
	/** The element the consumer names; none: the scope is read from the file. */
	ref?: Scl.Ref<TopologyStructuralTag>
	/** The refusal: its key and code, and what it lists. */
	expectedRefusal: { key: string; code: string; unclear: Unclear }
}

/** A named bay beside a TEMPLATE one. */
const namedBesideTemplateBay = /* xml */ `
	<SCL ${ns} ${id}="scl-1">
		<Substation name="TEMPLATE" ${id}="sub-1">
			<VoltageLevel name="TEMPLATE" ${id}="vl-1">
				<Bay name="TEMPLATE" ${id}="bay-1"/>
				<Bay name="B2" ${id}="bay-2"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`
const unclearBay: TestCase['expectedRefusal'] = {
	key: 'SSD_TEMPLATE_BESIDE_NAMED',
	code: 'SCL2025',
	unclear: {
		parent: { tagName: 'VoltageLevel', id: 'vl-1', name: 'TEMPLATE' },
		named: [{ tagName: 'Bay', id: 'bay-2', name: 'B2' }],
		template: { tagName: 'Bay', id: 'bay-1', name: 'TEMPLATE' },
	},
}

// A level of the template holding named elements and an element named TEMPLATE beside them is not a clear template:
// nothing tells whether the scaffolding or the named elements are to be acted on. Whatever the consumer names, it is
// refused, with the holder, the named elements and the TEMPLATE element.
describe('resolveSsdScope: named elements beside a TEMPLATE one', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a named bay beside a TEMPLATE one: refused, the file is not a clear template': {
			sourceXml: namedBesideTemplateBay,
			expectedRefusal: unclearBay,
			expectedQueries: ['//default:Bay[@name="B2"]'],
		},
		'two named voltage levels beside a TEMPLATE one, none chosen: refused, the file is not a clear template':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="scl-1">
					<Substation name="TEMPLATE" ${id}="sub-1">
						<VoltageLevel name="TEMPLATE" ${id}="vl-1">
							<Bay name="B1" ${id}="bay-1"/>
						</VoltageLevel>
						<VoltageLevel name="HV" ${id}="vl-2"/>
						<VoltageLevel name="MV" ${id}="vl-3"/>
					</Substation>
				</SCL>
			`,
				expectedRefusal: {
					key: 'SSD_TEMPLATE_BESIDE_NAMED',
					code: 'SCL2025',
					unclear: {
						parent: { tagName: 'Substation', id: 'sub-1', name: 'TEMPLATE' },
						named: [
							{ tagName: 'VoltageLevel', id: 'vl-2', name: 'HV' },
							{ tagName: 'VoltageLevel', id: 'vl-3', name: 'MV' },
						],
						template: { tagName: 'VoltageLevel', id: 'vl-1', name: 'TEMPLATE' },
					},
				},
				expectedQueries: ['//default:VoltageLevel[@name="HV"]'],
			},
		'the TEMPLATE voltage level chosen, a named one beside it: refused, the file is not a clear template':
			{
				sourceXml: /* xml */ `
				<SCL ${ns} ${id}="scl-1">
					<Substation name="TEMPLATE" ${id}="sub-1">
						<VoltageLevel name="TEMPLATE" ${id}="vl-1">
							<Bay name="B1" ${id}="bay-1"/>
						</VoltageLevel>
						<VoltageLevel name="V2" ${id}="vl-2">
							<Bay name="B2" ${id}="bay-2"/>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
				ref: { tagName: 'VoltageLevel', id: 'vl-1' },
				expectedRefusal: {
					key: 'SSD_TEMPLATE_BESIDE_NAMED',
					code: 'SCL2025',
					unclear: {
						parent: { tagName: 'Substation', id: 'sub-1', name: 'TEMPLATE' },
						named: [{ tagName: 'VoltageLevel', id: 'vl-2', name: 'V2' }],
						template: { tagName: 'VoltageLevel', id: 'vl-1', name: 'TEMPLATE' },
					},
				},
				expectedQueries: ['//default:Bay[@name="B1"]'],
			},
		'a bay linked to a TEMPLATE bay beside it, named: refused, the file is not a clear template': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="scl-1">
					<Substation name="TEMPLATE" ${id}="sub-1">
						<VoltageLevel name="TEMPLATE" ${id}="vl-1">
							<Bay name="TEMPLATE" uuid="b1-uuid" ${id}="bay-1">
								<ConnectivityNode name="L1" pathName="TEMPLATE/TEMPLATE/TEMPLATE/L1" uuid="node-uuid" ${id}="node-1"/>
							</Bay>
							<Bay name="B2" uuid="b2-uuid" ${id}="bay-2">
								<ConductingEquipment name="QA1" type="CBR" uuid="qa2-uuid" ${id}="equipment-2">
									<Terminal name="T1" connectivityNode="TEMPLATE/TEMPLATE/TEMPLATE/L1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="TEMPLATE" cNodeName="L1" cNodeUuid="node-uuid" ${id}="terminal-2"/>
								</ConductingEquipment>
							</Bay>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			ref: { tagName: 'Bay', id: 'bay-2' },
			expectedRefusal: {
				key: 'SSD_TEMPLATE_BESIDE_NAMED',
				code: 'SCL2025',
				unclear: {
					parent: { tagName: 'VoltageLevel', id: 'vl-1', name: 'TEMPLATE' },
					named: [{ tagName: 'Bay', id: 'bay-2', name: 'B2' }],
					template: { tagName: 'Bay', id: 'bay-1', name: 'TEMPLATE' },
				},
			},
			expectedQueries: ['//default:Bay[@name="B2"]'],
		},
		'a named substation beside a TEMPLATE one: refused with the file as the holder': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="scl-1">
					<Substation name="TEMPLATE" ${id}="sub-1"/>
					<Substation name="S1" ${id}="sub-2"/>
				</SCL>
			`,
			expectedRefusal: {
				key: 'SSD_TEMPLATE_BESIDE_NAMED',
				code: 'SCL2025',
				unclear: {
					parent: { tagName: 'SCL', id: 'scl-1' },
					named: [{ tagName: 'Substation', id: 'sub-2', name: 'S1' }],
					template: { tagName: 'Substation', id: 'sub-1', name: 'TEMPLATE' },
				},
			},
			expectedQueries: ['//default:Substation[@name="S1"]'],
		},
		'the named bay beside a TEMPLATE one chosen: refused all the same': {
			sourceXml: namedBesideTemplateBay,
			ref: { tagName: 'Bay', id: 'bay-2' },
			expectedRefusal: unclearBay,
			expectedQueries: ['//default:Bay[@name="B2"]'],
		},
		'the TEMPLATE bay beside a named one chosen: refused all the same': {
			sourceXml: namedBesideTemplateBay,
			ref: { tagName: 'Bay', id: 'bay-1' },
			expectedRefusal: unclearBay,
			expectedQueries: ['//default:Bay[@name="B2"]'],
		},
		'the TEMPLATE voltage level above a named bay beside a TEMPLATE one chosen: refused all the same':
			{
				sourceXml: namedBesideTemplateBay,
				ref: { tagName: 'VoltageLevel', id: 'vl-1' },
				expectedRefusal: unclearBay,
				expectedQueries: ['//default:Bay[@name="B2"]'],
			},
		'the TEMPLATE substation above a named bay beside a TEMPLATE one chosen: refused all the same':
			{
				sourceXml: namedBesideTemplateBay,
				ref: { tagName: 'Substation', id: 'sub-1' },
				expectedRefusal: unclearBay,
				expectedQueries: ['//default:Bay[@name="B2"]'],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		const resolved = resolveSsdScope(source.query, { ref: testCase.ref })
		const caught = await resolved.catch((error: unknown) => error)
		const refusal = toDialecteError(caught)
		expect({
			key: refusal?.key,
			code: refusal?.code,
			unclear: {
				parent: refusal?.meta?.parent,
				named: refusal?.meta?.named,
				template: refusal?.meta?.template,
			},
		}).toEqual(testCase.expectedRefusal)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
