import aBayTemplateWhoseLnodeIsOnlySpecifiedOnAnIedXml from './fixtures/a-bay-template-whose-lnode-is-only-specified-on-an-ied.xml?raw'

import { describe, expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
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

type SpecifiedCase = SclTest.BaseXmlTestCase & {
	expected: { carried: string[]; frameDependsOn: string[] }
}

// An LNode only specified on an IED (its specified naming) names no logical node by uuid: the IED is carried, and the
// group adding the LNode waits for nothing of it.
describe('query.lifecycle.report (ssd) - an LNode only specified on a carried IED', () => {
	const testCases: SclTest.TestCases<SpecifiedCase> = {
		// the bay's own LNode is unassigned (no lnUuid) and specified on the PTOC 1 of S1
		'a frame LNode only specified on an IED → the IED carried, the frame group waits for no IED': {
			sourceXml: aBayTemplateWhoseLnodeIsOnlySpecifiedOnAnIedXml,
			targetXml: projectXml,
			expected: { carried: ['IED:carried-ied'], frameDependsOn: [] },
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<SpecifiedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		})
		const groups = allGroups(report)
		const frameGroup = groups.find((group) => group.primary.sourceRef?.id === 'source-bay')
		expect({
			carried: groups
				.filter((group) => group.primary.tagName === 'IED')
				.map((group) => `${group.primary.tagName}:${group.primary.sourceRef?.id}`),
			frameDependsOn: (frameGroup?.dependsOn ?? []).filter((groupId) => groupId.startsWith('IED:')),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
