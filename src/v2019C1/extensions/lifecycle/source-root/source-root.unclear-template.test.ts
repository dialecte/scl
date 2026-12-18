import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	expected: { kind: 'none' }
}

// A level of the template holding named elements and an element named TEMPLATE beside them is not a clear template:
// no root is found there, and reading it never throws.
describe('query.lifecycle.sourceRoot.ssd: named elements beside a TEMPLATE one', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'ssd: a named bay beside a TEMPLATE bay → none, the file is not a clear template': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="scl-1">
					<Substation name="TEMPLATE" ${id}="substation-1">
						<VoltageLevel name="TEMPLATE" ${id}="voltage-level-1">
							<Bay name="TEMPLATE" ${id}="bay-1"/>
							<Bay name="B2" ${id}="bay-2"/>
						</VoltageLevel>
					</Substation>
				</SCL>
			`,
			expected: { kind: 'none' },
		},
		'ssd: a named substation beside a TEMPLATE one → none, the file is not a clear template': {
			sourceXml: /* xml */ `
				<SCL ${ns} ${id}="scl-1">
					<Substation name="TEMPLATE" ${id}="substation-1"/>
					<Substation name="S1" ${id}="substation-2"/>
				</SCL>
			`,
			expected: { kind: 'none' },
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		await expect(source.query.lifecycle.sourceRoot.ssd()).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
