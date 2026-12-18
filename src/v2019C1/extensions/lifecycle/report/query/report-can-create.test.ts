import rolesXml from '../../integration/copy/fixtures/a-function-in-roles.xml?raw'
import overTwoBaysXml from '../../integration/copy/fixtures/an-application-over-two-bays.xml?raw'
import projectSsdXml from '../../integration/copy/fixtures/another-ssd-of-the-project.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DecisionMapping } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

// An application allocating its function to the role "HMI_PC", placed under a bay of the project.
const applicationXml = /* xml */ `
	<SCL ${ns} ${id}="asd">
		<Substation name="TEMPLATE" ${id}="substation-s">
			<Private type="eIEC61850-6-100" ${id}="private-s">
				<eIEC61850-6-100:AllocationRole name="HMI_PC" uuid="role-source-uuid" ${id}="role-s">
					<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="function-source-uuid" ${id}="role-function-ref-s"/>
				</eIEC61850-6-100:AllocationRole>
				<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="application-source-uuid" ${id}="application-s">
					<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="function-role-s">
						<eIEC61850-6-100:FunctionRoleContent ${id}="function-role-content-s">
							<eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="function-source-uuid" ${id}="application-function-ref-s"/>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
					<eIEC61850-6-100:AllocationRoleRef allocationRole="TEMPLATE/HMI_PC" allocationRoleUuid="role-source-uuid" ${id}="role-ref-s"/>
				</eIEC61850-6-100:Application>
			</Private>
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level-s">
				<Bay name="TEMPLATE" ${id}="bay-s">
					<Function name="Prot" uuid="function-source-uuid" ${id}="function-s"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

// A project holding no role, and an empty bay.
const projectWithoutRoleXml = /* xml */ `
	<SCL ${ns} ${id}="scd">
		<Substation name="S1" ${id}="substation-t">
			<VoltageLevel name="V1" ${id}="voltage-level-t">
				<Bay name="B1" ${id}="bay-t"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`

function ref<GenericTag extends Scl.ElementsOf>(
	tagName: GenericTag,
	recordId: string,
): Scl.Ref<GenericTag> {
	return { tagName, id: recordId } as Scl.Ref<GenericTag>
}

const CREATE: DecisionMapping = { create: {} }

/** An operation of the report and the apply: what it places, where, as which scenario. */
type Operation =
	| {
			verb: 'asd'
			ref: Scl.Ref<'Application'>
			anchor: Scl.Ref<Scl.ElementsOf>
			scenario: 'copy' | 'instantiate' | 'template'
	  }
	| {
			verb: 'fsd'
			ref: Scl.Ref<'Function'>
			anchor: Scl.Ref<Scl.ElementsOf>
			scenario: 'copy'
	  }

type TestCase = SclTest.BaseXmlTestCase & {
	/** The document the operation is made in; the source document itself when none. */
	targetXml?: string
	operation: Operation
	/** The row asked about, by the record id of its source element. */
	row: string
	/** What the consumer decides for the row. */
	decision: DecisionMapping
	expected: {
		canCreate: boolean
		/** What the apply of the decision answers: `committed`, or the key of its refusal. */
		applied: string
	}
}

/** `committed`, or the key of the refusal the call is. */
function keyOf(error: unknown): string {
	return toDialecteError(error)?.key ?? String(error)
}

// A mapping says whether the consumer may decide `{ create }` for it: false where the apply refuses it (a copy creates no
// role and no level, a locked mapping is no choice), true where it creates. One table feeds the report and the apply.
const CREATE_CASES: SclTest.TestCases<TestCase> = {
	// a-function-in-roles.xml holds the role R; another-ssd-of-the-project.xml holds R too, under another record
	'a copied function whose role the project holds, create decided → canCreate false, refused OPTION_NOT_AVAILABLE':
		{
			sourceXml: rolesXml,
			targetXml: projectSsdXml,
			operation: {
				verb: 'fsd',
				ref: ref('Function', 'f1'),
				anchor: ref('Bay', 't-b9'),
				scenario: 'copy',
			},
			row: 'r',
			decision: CREATE,
			expected: { canCreate: false, applied: 'OPTION_NOT_AVAILABLE' },
		},
	// the copy lands beside itself, in the bay holding the role: the row is locked on it
	'a function copied beside itself, its role locked, create decided → canCreate false, refused OPTION_NOT_AVAILABLE':
		{
			sourceXml: rolesXml,
			operation: {
				verb: 'fsd',
				ref: ref('Function', 'f1'),
				anchor: ref('Bay', 'b1'),
				scenario: 'copy',
			},
			row: 'r',
			decision: CREATE,
			expected: { canCreate: false, applied: 'OPTION_NOT_AVAILABLE' },
		},
	// A2 composes functions of two bays: the level row of B3 is listed
	'an application copied over two levels, create decided for a level → canCreate false, refused OPTION_NOT_AVAILABLE':
		{
			sourceXml: overTwoBaysXml,
			operation: {
				verb: 'asd',
				ref: ref('Application', 'a2'),
				anchor: ref('VoltageLevel', 'vl2'),
				scenario: 'copy',
			},
			row: 'b3',
			decision: CREATE,
			expected: { canCreate: false, applied: 'OPTION_NOT_AVAILABLE' },
		},
	'an application instantiated, its role not in the project, create decided → canCreate true, created':
		{
			sourceXml: applicationXml,
			targetXml: projectWithoutRoleXml,
			operation: {
				verb: 'asd',
				ref: ref('Application', 'application-s'),
				anchor: ref('Bay', 'bay-t'),
				scenario: 'instantiate',
			},
			row: 'role-s',
			decision: CREATE,
			expected: { canCreate: true, applied: 'committed' },
		},
}

describe('query.lifecycle.report - canCreate of the row a decision is about', () => {
	async function act({ source, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		const document = target ?? source
		const reported = await report(document.query, {
			...testCase.operation,
			sourceQuery: source.query,
		})
		const row = reported.mappings.find((mapping) => mapping.id === testCase.row)
		expect(row?.canCreate).toBe(testCase.expected.canCreate)
	}

	runSclTestCases.withoutExport({ testCases: CREATE_CASES, act })
})

describe('tx.lifecycle.apply - a create decision for the row', () => {
	async function act({ source, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		const document = target ?? source
		const lifecycleTarget = { ...testCase.operation, sourceQuery: source.query }
		const resolution = { mappings: new Map([[testCase.row, testCase.decision]]) }
		const applied = await report(document.query, { ...lifecycleTarget, resolution })
			.then(async function applyTheDecision(decided) {
				await document.transaction(async function applyIt(tx) {
					await apply(tx, { ...lifecycleTarget, report: decided, resolution })
				})
				return 'committed'
			})
			.catch(keyOf)
		expect(applied).toBe(testCase.expected.applied)
	}

	runSclTestCases.withoutExport({ testCases: CREATE_CASES, act })
})

describe('canCreate and the apply of a create decision - one table, one answer', () => {
	for (const [name, testCase] of Object.entries(CREATE_CASES)) {
		it(`${name}, report and apply agree`, () => {
			expect(testCase.expected.canCreate).toBe(testCase.expected.applied === 'committed')
		})
	}
})

// a-function-in-roles.xml and another-ssd-of-the-project.xml: R of the source maps onto R of the project, record t-r
describe('tx.lifecycle.apply - an existing decision for a role of a copied function', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a copied function whose role the project holds, existing decided → canCreate false, accepted':
			{
				sourceXml: rolesXml,
				targetXml: projectSsdXml,
				operation: {
					verb: 'fsd',
					ref: ref('Function', 'f1'),
					anchor: ref('Bay', 't-b9'),
					scenario: 'copy',
				},
				row: 'r',
				decision: { existing: ref('AllocationRole', 't-r') },
				expected: { canCreate: false, applied: 'committed' },
			},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycleTarget = { ...testCase.operation, sourceQuery: source.query }
		const resolution = { mappings: new Map([[testCase.row, testCase.decision]]) }
		const decided = await report(target.query, { ...lifecycleTarget, resolution })
		const row = decided.mappings.find((mapping) => mapping.id === testCase.row)
		await target.transaction(async function applyIt(tx) {
			await apply(tx, { ...lifecycleTarget, report: decided, resolution })
		})
		expect(row?.canCreate).toBe(testCase.expected.canCreate)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type EveryRowCase = SclTest.BaseXmlTestCase & { targetXml: string; operation: Operation }

describe('query.lifecycle.report - canCreate on every mapping of a report', () => {
	const testCases: SclTest.TestCases<EveryRowCase> = {
		'an application instantiated → every mapping, per instance and listed, has a boolean canCreate, appliedRef kept after the apply':
			{
				sourceXml: applicationXml,
				targetXml: projectWithoutRoleXml,
				operation: {
					verb: 'asd',
					ref: ref('Application', 'application-s'),
					anchor: ref('Bay', 'bay-t'),
					scenario: 'instantiate',
				},
			},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<EveryRowCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycleTarget = { ...testCase.operation, sourceQuery: source.query }
		const reported = await report(target.query, lifecycleTarget)
		const perInstance = reported.instances.flatMap((instance) => instance.mappings)
		expect(perInstance.length).toBeGreaterThan(0)
		expect(
			[...reported.mappings, ...perInstance].map((mapping) => typeof mapping.canCreate),
		).toEqual([...reported.mappings, ...perInstance].map(() => 'boolean'))
		await target.transaction(async function applyIt(tx) {
			await apply(tx, { ...lifecycleTarget, report: reported })
		})
		expect(reported.mappings.some((mapping) => mapping.appliedRef)).toBe(true)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
