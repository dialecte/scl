import aBayWhoseVoltageLevelAloneIsBoundToAnIedXml from './fixtures/a-bay-whose-voltage-level-alone-is-bound-to-an-ied.xml?raw'
import linkedBaysAndAThirdBoundToAnIedXml from './fixtures/linked-bays-and-a-third-bound-to-an-ied.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<!-- no Communication, no IED -->
	</SCL>
`

type ForkCase = SclTest.BaseXmlTestCase & {
	expected: { refused: string | undefined }
}

// A fork is refused only for the IEDs the scope's own LNodes are bound to: an LNode of a level above the scope, or of a
// unit the placement leaves out, refuses nothing.
describe('query.lifecycle.report (ssd) - a fork of a scope binding no IED', () => {
	const testCases: SclTest.TestCases<ForkCase> = {
		// Q01 binds nothing; only the voltage level above it holds an LNode bound to X
		'a fork of a bay binding nothing under a level bound to an IED → reported, not refused': {
			sourceXml: aBayWhoseVoltageLevelAloneIsBoundToAnIedXml,
			targetXml: projectXml,
			expected: { refused: undefined },
		},
		// naming Q01 places Q01 and Q02, bound to nothing; Q03, left out, is bound to S2
		'a fork of linked bays binding nothing, a unit left out bound to an IED → reported, not refused':
			{
				sourceXml: linkedBaysAndAThirdBoundToAnIedXml,
				targetXml: projectXml,
				expected: { refused: undefined },
			},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<ForkCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const refused = await target.query.lifecycle
			.report({ verb: 'ssd', sourceQuery: source.query, ref: scopeRef, anchor, scenario: 'fork' })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key ?? 'unknown',
			)
		expect({ refused }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
