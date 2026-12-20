import { ref } from './copy-helpers'
import { COPY } from './copy-helpers.constants'
import functionXml from './fixtures/a-function-to-copy.xml?raw'
import applicationsXml from './fixtures/applications-to-copy.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	openSclDocument,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleReportParams } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// a-function-to-copy.xml: S1/VL1/B1 holds F1 (its SF1, sf1), IED P1; applications-to-copy.xml: A1 composing F1 and F2 in
// B1.

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

/** A document holding a FunctionTemplate, as an FSD does. */
const functionTemplateXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Substation name="S1" ${id}="s1">
			<VoltageLevel name="VL1" ${id}="vl1">
				<Bay name="B1" ${id}="b1"/>
			</VoltageLevel>
		</Substation>
		<Private type="eIEC61850-6-100" ${id}="project-private">
			<eIEC61850-6-100:FunctionTemplate name="FT" uuid="ft" ${id}="ft">
				<eIEC61850-6-100:LNode iedName="None" lnClass="PTRC" lnInst="1" uuid="ft-ln" ${id}="ft-ln"/>
			</eIEC61850-6-100:FunctionTemplate>
		</Private>
	</SCL>
`

/** A refusal as the cases compare it: its key and its meta. */
type Refused = { key: string; meta: unknown }

type RefusedCase = SclTest.BaseXmlTestCase & {
	/** The copy, given the query of the document it is pasted into and of the one it is read from. */
	target: (queries: {
		query: Core.Query<Config>
		other: Core.Query<Config>
	}) => LifecycleReportParams
	expected: Refused
}

const SUBFUNCTION_SF1 = ref('SubFunction', 'sf1')
const BAY_B2 = ref('Bay', 'b2')
const NOT_A_COPY = {
	key: 'OPTION_NOT_AVAILABLE',
	meta: { option: 'scenario', value: 'copy', reason: 'copy-not-offered' },
}

// What a copy cannot do yet is refused at its entry, by the report and by the apply alike, before anything is read or
// written: another verb than fsd, asd, ssd and ied, a root other than a Function, a SubFunction, an Application or an IED, an
// application merged onto the functions it composes.
describe('copy - refused at its entry', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		// an untyped caller: the type refuses a verb a copy does not know
		'B1 copied with an unknown verb → OPTION_NOT_AVAILABLE': {
			sourceXml: functionXml,
			target: ({ query }) =>
				copyOf({
					verb: 'xyz' as never,
					sourceQuery: query,
					ref: ref('Bay', 'b1'),
					anchor: ref('VoltageLevel', 'vl1'),
				}),
			expected: NOT_A_COPY,
		},
		// a SubFunction is a root of a copy, not of an instantiation
		'SF1 instantiated as the root → OPTION_NOT_AVAILABLE, a SubFunction is a copy root only': {
			sourceXml: functionXml,
			target: ({ query }) => {
				// @ts-expect-error a SubFunction ref is typed for a copy only
				const instantiated: LifecycleReportParams = {
					verb: 'fsd',
					sourceQuery: query,
					ref: ref('SubFunction', 'sf1'),
					anchor: ref('Bay', 'b2'),
					scenario: 'instantiate',
				}
				return instantiated
			},
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'ref', value: 'SubFunction', reason: 'copy-root-only' },
			},
		},
		// an application is copied from an Application only
		'SF1 copied with the asd verb → OPTION_NOT_AVAILABLE, a SubFunction is no Application': {
			sourceXml: functionXml,
			target: ({ query }) =>
				copyOf({
					verb: 'asd',
					sourceQuery: query,
					ref: ref('SubFunction', 'sf1') as never,
					anchor: ref('Bay', 'b2'),
				}),
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'ref', value: 'SubFunction', reason: 'copy-not-offered' },
			},
		},
		'a FunctionTemplate copied → OPTION_NOT_AVAILABLE, a FunctionTemplate is no copy root': {
			sourceXml: functionTemplateXml,
			target: ({ query }) =>
				copyOf({
					verb: 'fsd',
					sourceQuery: query,
					ref: ref('FunctionTemplate', 'ft'),
					anchor: ref('Bay', 'b1'),
				}),
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'ref', value: 'FunctionTemplate', reason: 'copy-not-offered' },
			},
		},
		// A1 composes F1 and F2 in B1
		'A1 copied merging its functions onto those it composes → OPTION_NOT_AVAILABLE': {
			sourceXml: applicationsXml,
			target: ({ query }) => ({
				...copyOf({
					verb: 'asd',
					sourceQuery: query,
					ref: ref('Application', 'a1'),
					anchor: ref('Bay', 'b2'),
				}),
				resolution: { sharedFunctions: 'merge' },
			}),
			expected: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'sharedFunctions', value: 'merge', reason: 'copy-not-offered' },
			},
		},
	}

	async function act({ testCase, source, project }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const other = await openSclDocument({ project, xml: functionXml, label: 'another-document' })
		const target = testCase.target({ query: source.query, other: other.query })
		const reported = source.query.lifecycle.report(target).then(() => 'reported', refusedWith)
		const applied = source
			.transaction(async function applyTheCopy(tx) {
				await tx.lifecycle.apply({ ...target, report: AN_EMPTY_REPORT })
			})
			.then(() => 'applied', refusedWith)
		await expect(Promise.all([reported, applied])).resolves.toEqual([
			testCase.expected,
			testCase.expected,
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A SubFunction is the root of a copy only: the entry that writes a template refuses it too, as `report` and `apply` do.
describe('tx.lifecycle.update.fsd - a SubFunction root outside a copy', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the function document holds the SubFunction SF1 under a Function
		'SF1 updated as the root of a template → OPTION_NOT_AVAILABLE, a SubFunction is a copy root only':
			{
				sourceXml: functionXml,
			},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const refused = source
			.transaction(async function updateTheTemplate(tx) {
				await tx.lifecycle.update.fsd({
					sourceQuery: source.query,
					functionRef: SUBFUNCTION_SF1,
					targetParent: BAY_B2,
					scenario: 'template',
				})
			})
			.then(() => 'updated', refusedWith)
		await expect(refused).resolves.toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'ref', value: 'SubFunction', reason: 'copy-root-only' },
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** A report with nothing in it: the refusal at the apply's entry comes before the report is read. */
const AN_EMPTY_REPORT: DiffReport = {
	instances: [],
	needsDecisions: false,
	summary: { added: 0, removed: 0, modified: 0, moved: 0, kept: 0 },
	mappings: [],
	templateInstances: [],
}

/** The copy of a target, typed loosely: a caller that does not type-check may ask for any verb. */
function copyOf(params: {
	verb: string
	sourceQuery: Core.Query<Config>
	ref: Scl.Ref<Scl.ElementsOf>
	anchor: Scl.Ref<Scl.ElementsOf>
}): LifecycleReportParams {
	return { ...params, scenario: COPY } as unknown as LifecycleReportParams
}

/** The key and the meta of the refusal an error is. */
function refusedWith(error: unknown): Refused {
	const refusal = toDialecteError(error)
	return { key: refusal?.key ?? String(error), meta: refusal?.meta }
}
