import aBayTemplateCarryingOneSpecificationIedXml from './query/fixtures/a-bay-template-carrying-one-specification-ied.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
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

type MismatchCase = SclTest.BaseXmlTestCase & {
	/** What the report is made with for the carried IEDs' taken names. */
	reportCollisions: IedCollisions
	/** What the apply is asked with: absent, the default. */
	applyCollisions?: IedCollisions
	expected: { key: string; meta: Record<string, unknown> }
}

// The report of a substation template names what its carried IEDs do with a taken name: an apply asked otherwise is
// refused before anything is written.
describe('tx.lifecycle.apply (ssd) - a report made for other collisions', () => {
	const testCases: SclTest.TestCases<MismatchCase> = {
		// the bay's LNode is bound to the specification IED S1; the project holds no IED
		'a report made with collisions refuse, applied without collisions → refused REPORT_TARGET_MISMATCH on collisions, nothing written':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectXml,
				reportCollisions: 'refuse',
				expected: { key: 'REPORT_TARGET_MISMATCH', meta: { field: 'collisions' } },
				expectedQueries: ['//default:Substation[@name="S1"]/default:VoltageLevel[@name="E1"]'],
				unexpectedQueries: ['//default:Bay', '//default:IED', '//default:Communication'],
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<MismatchCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		} as const
		const report = await target.query.lifecycle.report({
			...lifecycle,
			collisions: testCase.reportCollisions,
		})
		const refusal = await target
			.transaction(async function applySsd(tx) {
				await tx.lifecycle.apply({ ...lifecycle, collisions: testCase.applyCollisions, report })
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
