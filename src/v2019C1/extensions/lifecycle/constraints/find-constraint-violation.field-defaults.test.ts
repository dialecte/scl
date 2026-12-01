import { findConstraintViolation } from './find-constraint-violation'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type DefaultKeyCase = SclTest.BaseXmlTestCase & {
	candidate: Record<string, string>
	fieldDefaults: 'schema' | 'stored'
	expected: string | null
}

// A logical node's key in its logical device is inst + lnClass + prefix; prefix defaults to "". Read as the schema
// reads it, an LGOS2 written with no prefix holds the key an LGOS2 with no prefix holds; read as stored, it is outside.
describe('findConstraintViolation - a key field absent, read with its schema default or as stored', () => {
	const ldXml = /* xml */ `
		<SCL ${ns} ${id}="root">
			<IED name="P1" ${id}="ied">
				<AccessPoint name="AP1">
					<Server>
						<Authentication/>
						<LDevice inst="LD0" ${id}="ld">
							<LN0 lnClass="LLN0" inst="" lnType="T"/>
							<!-- no prefix: the default "" -->
							<LN lnClass="LGOS" inst="2" lnType="T" ${id}="lgos2"/>
						</LDevice>
					</Server>
				</AccessPoint>
			</IED>
		</SCL>
	`
	const testCases: SclTest.TestCases<DefaultKeyCase> = {
		'schema, an LGOS2 with no prefix beside an LGOS2 with no prefix → collides on uniqueLNInLDevice':
			{
				sourceXml: ldXml,
				candidate: { lnClass: 'LGOS', inst: '2' },
				fieldDefaults: 'schema',
				expected: 'lgos2',
			},
		'schema, an LGOS2 with prefix Q beside an LGOS2 with no prefix → no collision': {
			sourceXml: ldXml,
			candidate: { lnClass: 'LGOS', inst: '2', prefix: 'Q' },
			fieldDefaults: 'schema',
			expected: null,
		},
		'stored, an LGOS2 with no prefix beside an LGOS2 with no prefix → no collision, outside the key':
			{
				sourceXml: ldXml,
				candidate: { lnClass: 'LGOS', inst: '2' },
				fieldDefaults: 'stored',
				expected: null,
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<DefaultKeyCase>): Promise<void> {
		const violation = await findConstraintViolation(source.query, {
			parentRef: { tagName: 'LDevice', id: 'ld' } as Scl.Ref<'LDevice'>,
			childTag: 'LN',
			candidate: testCase.candidate,
			fieldDefaults: testCase.fieldDefaults,
		})
		expect(violation?.offendingId ?? null).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
