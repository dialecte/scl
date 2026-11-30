import aBayTemplateCarryingOneSpecificationIedXml from './fixtures/a-bay-template-carrying-one-specification-ied.xml?raw'
import aBayTemplateCarryingTwoIedsOnOneSubnetworkXml from './fixtures/a-bay-template-carrying-two-ieds-on-one-subnetwork.xml?raw'
import aBayTemplateWithAnUnassignedLnodeBesideACarriedIedXml from './fixtures/a-bay-template-with-an-unassigned-lnode-beside-a-carried-ied.xml?raw'
import aBayWhoseVoltageLevelAloneIsBoundToAnIedXml from './fixtures/a-bay-whose-voltage-level-alone-is-bound-to-an-ied.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionGroup, DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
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

type CarriedGroup = { primary: string; change: string; companions: string[] }

type PlacedCase = SclTest.BaseXmlTestCase & {
	expected: {
		needsDecisions: boolean
		instanceCount: number
		carriedAt: number
		carried: { rootRef: undefined; groups: CarriedGroup[] }[]
	}
}

// A substation template placed for the first time places the IEDs its logical nodes are bound to: one instance per IED,
// after the frame, its group adding the IED with what its connections add to the project's communication.
describe('query.lifecycle.report (ssd) - the IEDs a substation template carries, on a first placement', () => {
	const testCases: SclTest.TestCases<PlacedCase> = {
		// the bay's LNode is bound to the PTOC 1 of the specification IED S1, connected on W01
		'a bay template carrying one specification IED, empty project → one IED instance with its connection, fast track':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectXml,
				expected: {
					needsDecisions: false,
					instanceCount: 2,
					carriedAt: 1,
					carried: [
						{
							rootRef: undefined,
							groups: [
								{
									primary: 'IED:carried-ied',
									change: 'added',
									// what the IED holds, added with it, then its connection on W01
									companions: [
										'AccessPoint',
										'Server',
										'Authentication',
										'LDevice',
										'LN0',
										'LN',
										'Communication',
									],
								},
							],
						},
					],
				},
			},
		// the bay Q01 binds nothing; only the voltage level above it holds an LNode bound to X
		'a bay binding nothing under a level whose own LNode is bound to an IED → no IED instance': {
			sourceXml: aBayWhoseVoltageLevelAloneIsBoundToAnIedXml,
			targetXml: projectXml,
			expected: { needsDecisions: false, instanceCount: 1, carriedAt: -1, carried: [] },
		},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<PlacedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		})
		const carried = report.instances.filter((instance) =>
			instance.groups.some((group) => group.primary.tagName === 'IED'),
		)
		expect({
			needsDecisions: report.needsDecisions,
			instanceCount: report.instances.length,
			carriedAt: report.instances.findIndex((instance) => carried.includes(instance)),
			carried: carried.map((instance) => ({
				rootRef: instance.rootRef,
				groups: instance.groups.map((group) => ({
					primary: `${group.primary.tagName}:${group.primary.sourceRef?.id}`,
					change: group.primary.change,
					companions: group.companions.map((companion) => companion.tagName),
				})),
			})),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type DependencyCase = SclTest.BaseXmlTestCase & {
	/** The template element whose group adds the LNode. */
	lnodeHolder: string
	expected: { dependsOn: string[] }
}

// An LNode of the template bound to a logical node of a carried IED goes with the IED: the group adding it depends on
// the IED's.
describe('query.lifecycle.report (ssd) - an LNode bound to a carried IED waits for it', () => {
	const testCases: SclTest.TestCases<DependencyCase> = {
		// the bay's own LNode names the PTOC 1 of S1 by its lnUuid: the bay's group adds it
		'a frame LNode bound to the carried logical node → the frame group depends on the IED group': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: projectXml,
			lnodeHolder: 'source-bay',
			expected: { dependsOn: ['IED:carried-ied'] },
		},
		// PROT holds an unassigned LNode (no lnUuid, bound to no IED); the bay's own LNode is bound to S1
		'an unassigned LNode beside a carried IED → its function waits for the bay only, never the IED':
			{
				sourceXml: aBayTemplateWithAnUnassignedLnodeBesideACarriedIedXml,
				targetXml: projectXml,
				lnodeHolder: 'source-function',
				expected: { dependsOn: ['Bay:source-bay'] },
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<DependencyCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		})
		const holderGroup = allGroups(report).find(
			(group) => group.primary.sourceRef?.id === testCase.lnodeHolder,
		)
		expect({ dependsOn: holderGroup?.dependsOn }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type NameCase = SclTest.BaseXmlTestCase & {
	collisions?: IedCollisions
	expected: {
		needsDecisions: boolean
		carried: Pick<DecisionGroup, 'requiresDecision' | 'needsName'>[]
	}
}

// the project already holds an IED named S1, the name of the IED the template carries
const projectHoldingS1Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="S1" manufacturer="M" uuid="50000000-0000-4000-8000-000000000001" ${id}="project-ied"/>
	</SCL>
`

// A carried IED whose name the project holds takes the next free name, or, when the placement refuses a taken name,
// waits for one with the name numbering would write proposed, as an IED placed alone does.
describe('query.lifecycle.report (ssd) - a carried IED whose name the project holds', () => {
	const testCases: SclTest.TestCases<NameCase> = {
		// the bay's LNode is bound to S1, a name the project holds
		'the project holds S1, collisions refuse → the IED group asks for a name, S1_1 proposed, decisions needed':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectHoldingS1Xml,
				collisions: 'refuse',
				expected: {
					needsDecisions: true,
					carried: [
						{ requiresDecision: 'name-taken', needsName: { taken: 'S1', proposal: 'S1_1' } },
					],
				},
			},
		// the bay's LNode is bound to S1, a name the project holds
		'the project holds S1, collisions default → numbered by the apply, no name asked, fast track': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: projectHoldingS1Xml,
			expected: { needsDecisions: false, carried: [{}] },
		},
		// the bay's LNode is bound to S1, a name the project holds
		'the project holds S1, collisions number asked → numbered by the apply, no name asked, fast track':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectHoldingS1Xml,
				collisions: 'number',
				expected: { needsDecisions: false, carried: [{}] },
			},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<NameCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
			collisions: testCase.collisions,
		})
		const iedGroups = allGroups(report).filter((group) => group.primary.tagName === 'IED')
		expect({
			needsDecisions: report.needsDecisions,
			carried: iedGroups.map((group) => ({
				...(group.requiresDecision ? { requiresDecision: group.requiresDecision } : {}),
				...(group.needsName ? { needsName: group.needsName } : {}),
			})),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type RefusedCase = SclTest.BaseXmlTestCase & {
	expected: { key: string; meta: Record<string, unknown> }
}

// A fork keeps the file's identity: a substation template carrying IEDs is not forked into a project.
describe('query.lifecycle.report (ssd) - a fork of a template carrying IEDs', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		// the bay's LNode is bound to the specification IED S1
		'a fork of a bay template carrying an IED → refused, the project left as it was': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: projectXml,
			expected: { key: 'OPTION_NOT_AVAILABLE', meta: { option: 'scenario', value: 'fork' } },
			expectedQueries: ['//default:Substation[@name="S1"]/default:VoltageLevel[@name="E1"]'],
			unexpectedQueries: ['//default:Bay', '//default:IED', '//default:Communication'],
		},
		// the project holds the bay Q01 by its uuid, its LNode by its uuid unbound; the fork would bind it to S1
		'a fork of a held bay whose LNode the revision binds to a carried IED → refused, the project left as it was':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: /* xml */ `
					<SCL ${ns} ${id}="project-root">
						<Substation name="S1" ${id}="project-substation">
							<VoltageLevel name="E1" ${id}="project-voltage-level">
								<Bay name="Q01" uuid="40000000-0000-4000-8000-000000000001" ${id}="project-bay">
									<LNode iedName="None" lnClass="PTOC" lnInst="1" lnType="PTOC_T" uuid="40000000-0000-4000-8000-000000000002" ${id}="project-lnode"/>
								</Bay>
							</VoltageLevel>
						</Substation>
						<!-- no Communication, no IED -->
					</SCL>
				`,
				expected: { key: 'OPTION_NOT_AVAILABLE', meta: { option: 'scenario', value: 'fork' } },
				expectedQueries: [
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="None"][@lnClass="PTOC"]',
				],
				unexpectedQueries: ['//default:IED', '//default:Communication'],
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<RefusedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const refusal = await target.query.lifecycle
			.report({ verb: 'ssd', sourceQuery: source.query, ref: scopeRef, anchor, scenario: 'fork' })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type SharedSubnetworkCase = SclTest.BaseXmlTestCase & {
	expected: { carried: { primary: string; communication: string[] }[] }
}

// Each carried IED lists, as a companion of its group, what its connections add to the project's communication: two
// IEDs on one subnetwork the project lacks each list that subnetwork, with their own connection only.
describe('query.lifecycle.report (ssd) - two carried IEDs on one subnetwork', () => {
	const testCases: SclTest.TestCases<SharedSubnetworkCase> = {
		// S1 and S2 are both connected on W01; the project holds no Communication
		'two carried IEDs connected on one subnetwork, empty project → each lists the Communication with W01 and its connection':
			{
				sourceXml: aBayTemplateCarryingTwoIedsOnOneSubnetworkXml,
				targetXml: projectXml,
				expected: {
					carried: [
						{
							primary: 'IED:first-ied',
							communication: [
								'Communication:source-communication',
								'SubNetwork:source-sub-network',
								'ConnectedAP:s1-connected-ap',
							],
						},
						{
							primary: 'IED:second-ied',
							communication: [
								'Communication:source-communication',
								'SubNetwork:source-sub-network',
								'ConnectedAP:s2-connected-ap',
							],
						},
					],
				},
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<SharedSubnetworkCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		})
		const iedGroups = allGroups(report).filter((group) => group.primary.tagName === 'IED')
		expect({
			carried: iedGroups.map((group) => ({
				primary: `${group.primary.tagName}:${group.primary.sourceRef?.id}`,
				communication: group.companions
					.filter((companion) => companion.tagName === 'Communication')
					.flatMap(labelled),
			})),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** A companion and what it holds, each as `<tag>:<template record id>`, depth first. */
function labelled(node: DiffNode): string[] {
	return [`${node.tagName}:${node.sourceRef?.id}`, ...node.children.flatMap(labelled)]
}
