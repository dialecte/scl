import aBayTemplateCarryingOneSpecificationIedXml from '../report/query/fixtures/a-bay-template-carrying-one-specification-ied.xml?raw'
import aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml from '../report/query/fixtures/a-bay-template-whose-carried-ied-subscribes-to-an-ied-not-carried.xml?raw'
import aBayTemplateWhoseLnodeIsOnlySpecifiedOnAnIedXml from '../report/query/fixtures/a-bay-template-whose-lnode-is-only-specified-on-an-ied.xml?raw'
import twoBayTemplateWhoseSecondIedSubscribesToTheFirstXml from '../report/query/fixtures/two-bay-template-whose-second-ied-subscribes-to-the-first.xml?raw'
import aBayTemplateCarryingS1AndS11Xml from './fixtures/a-bay-template-carrying-s1-and-s1-1.xml?raw'
import aBayTemplateWhoseCarriedIedsNameEachOtherXml from './fixtures/a-bay-template-whose-carried-ieds-name-each-other.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { IedCollisions, InputProposals } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionGroup, GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

const emptyProjectXml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<!-- no Communication, no IED -->
	</SCL>
`

const projectHoldingS1Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="S1" uuid="60000000-0000-4000-8000-000000000011" ${id}="project-s1">
			<AccessPoint name="AP1" ${id}="project-s1-access-point">
				<Server ${id}="project-s1-server">
					<Authentication ${id}="project-s1-authentication"/>
					<LDevice inst="LD1" ${id}="project-s1-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="60000000-0000-4000-8000-000000000012" ${id}="project-s1-lln0"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

const projectHoldingP2Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="P2" uuid="60000000-0000-4000-8000-000000000001" ${id}="project-p2">
			<AccessPoint name="AP1" ${id}="project-p2-access-point">
				<Server ${id}="project-p2-server">
					<Authentication ${id}="project-p2-authentication"/>
					<LDevice inst="LD1" ${id}="project-p2-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="60000000-0000-4000-8000-000000000002" ${id}="project-p2-lln0"/>
						<LN lnClass="XCBR" inst="1" prefix="" lnType="XCBR_T" uuid="60000000-0000-4000-8000-000000000003" ${id}="project-p2-xcbr"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

type DecidedCase = SclTest.BaseXmlTestCase & {
	collisions?: IedCollisions
	inputProposals?: InputProposals
	/** The consumer's decision per group, by the template element its primary is; a group not named is accepted. */
	decisions: Readonly<Record<string, GroupDecision>>
	/** The name each carried IED's group asks for, by the template IED. */
	expectedNames: Readonly<Record<string, DecisionGroup['needsName']>>
	expectedRefusal?: { key: string; meta: Record<string, unknown> }
}

/** Report the bay of the template, then apply it with the case's resolution; the names asked and the refusal checked. */
async function reportThenApply({
	source,
	target,
	testCase,
}: SclTest.ActParams<DecidedCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	const lifecycle = {
		verb: 'ssd',
		sourceQuery: source.query,
		ref: scopeRef,
		anchor,
		scenario: 'instantiate',
		collisions: testCase.collisions,
	} as const
	const report = await target.query.lifecycle.report({
		...lifecycle,
		resolution: { inputProposals: testCase.inputProposals },
	})
	const groups = report.instances.flatMap((instance) => instance.groups)
	const names = Object.fromEntries(
		groups
			.filter((group) => group.primary.tagName === 'IED')
			.map((group) => [group.primary.sourceRef?.id, group.needsName]),
	)
	expect(names).toEqual(testCase.expectedNames)
	const decisions = new Map(
		groups.map((group) => [
			group.id,
			testCase.decisions[group.primary.sourceRef?.id ?? ''] ?? 'accept',
		]),
	)
	const refusal = await target
		.transaction(async function applySsd(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions, inputProposals: testCase.inputProposals },
			})
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
	expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual(testCase.expectedRefusal)
	return { assertOn: 'target' }
}

// The name of each carried IED is claimed in document order against the project and the other carried IEDs: the name
// the report proposes is the one the apply writes, numbered by default, chosen by the consumer under 'refuse'.
describe('tx.lifecycle.apply (ssd) - the names the carried IEDs take', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// S1 and S1_1 carried, both bound from Q01 and on W01; the project holds an IED S1
		'S1 and S1_1 carried into a project holding S1, by default → S1 numbered S1_2, S1_1 kept, each bay LNode naming its copy':
			{
				sourceXml: aBayTemplateCarryingS1AndS11Xml,
				targetXml: projectHoldingS1Xml,
				decisions: {},
				expectedNames: { 'first-ied': undefined, 'second-ied': undefined },
				expectedQueries: [
					'/default:SCL[count(default:IED)=3]/default:IED[@name="S1_2"][@templateUuid="93000000-0000-4000-8000-000000000020"]',
					'/default:SCL/default:IED[@name="S1_1"][@templateUuid="93000000-0000-4000-8000-000000000040"]',
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="S1_2"][@lnUuid=/default:SCL/default:IED[@name="S1_2"]//default:LN[@lnClass="PTOC"]/@uuid]',
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="S1_1"][@lnUuid=/default:SCL/default:IED[@name="S1_1"]//default:LN[@lnClass="PTOC"]/@uuid]',
				],
			},
		// S1 and S1_1 carried, both bound from Q01 and on W01; the project holds an IED S1
		'S1 and S1_1 carried into a project holding S1, collisions refuse, the proposal taken → S1 asked a name proposing S1_2, written S1_2':
			{
				sourceXml: aBayTemplateCarryingS1AndS11Xml,
				targetXml: projectHoldingS1Xml,
				collisions: 'refuse',
				decisions: { 'first-ied': { action: 'accept', values: { name: 'S1_2' } } },
				expectedNames: {
					'first-ied': { taken: 'S1', proposal: 'S1_2' },
					'second-ied': undefined,
				},
				expectedQueries: [
					'/default:SCL[count(default:IED)=3]/default:IED[@name="S1_2"][@templateUuid="93000000-0000-4000-8000-000000000020"]',
					'/default:SCL/default:IED[@name="S1_1"][@templateUuid="93000000-0000-4000-8000-000000000040"]',
				],
			},
		// the bay's LNode is bound to the PTOC 1 of S1, connected on W01; the project holds an IED S1
		'one carried S1, collisions refuse, BAY1_S1 chosen → placed as BAY1_S1, the bay LNode and its connection naming it':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectHoldingS1Xml,
				collisions: 'refuse',
				decisions: { 'carried-ied': { action: 'accept', values: { name: 'BAY1_S1' } } },
				expectedNames: { 'carried-ied': { taken: 'S1', proposal: 'S1_1' } },
				expectedQueries: [
					'/default:SCL[count(default:IED)=2]/default:IED[@name="BAY1_S1"]',
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="BAY1_S1"]',
					'//default:SubNetwork[@name="W01"]/default:ConnectedAP[@iedName="BAY1_S1"]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: reportThenApply })
})

// What names a carried IED among the IEDs placed with it follows the name it takes, whatever the project holds: an
// input bound to it, a specification naming it (sIedName), an object reference value naming its devices.
describe('tx.lifecycle.apply (ssd) - what the carried IEDs name among themselves follows their names', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// S1 and P1 carried; P1's input and value name S1, specified-lnode is specified on S1; the project holds S1
		'S1 numbered S1_1 beside the project S1 → P1 input, the specification and both object reference values name S1_1; the project S1 untouched':
			{
				sourceXml: aBayTemplateWhoseCarriedIedsNameEachOtherXml,
				targetXml: projectHoldingS1Xml,
				decisions: {},
				expectedNames: { 's1-ied': undefined, 'p1-ied': undefined },
				expectedQueries: [
					'/default:SCL[count(default:IED)=3]/default:IED[@name="S1_1"][@templateUuid="a1000000-0000-4000-8000-000000000010"]',
					'/default:SCL/default:IED[@name="P1"]//default:ExtRef[@iedName="S1_1"][@lnUuid=/default:SCL/default:IED[@name="S1_1"]//default:LN[@lnClass="PTOC"]/@uuid]',
					'//default:Bay[@name="Q01"]/default:LNode[@lnInst="2"]//v2019C1:LNodeSpecNaming[@sIedName="S1_1"]',
					'/default:SCL/default:IED[@name="P1"]//default:DAI[@name="setSrcRef"]/default:Val[text()="S1_1LD1/PTOC1.Beh"]',
					'/default:SCL/default:IED[@name="S1_1"]//default:DAI[@name="setSrcRef"]/default:Val[text()="S1_1LD1/LLN0.Beh"]',
					'/default:SCL/default:IED[@name="S1"][@uuid="60000000-0000-4000-8000-000000000011"]',
				],
				unexpectedQueries: ['//default:Val[starts-with(text(), "S1LD1")]', '//@sIedName[.="S1"]'],
			},
	}

	runSclTestCases.withExport({ testCases, act: reportThenApply })
})

// An input of a carried IED from an IED the placement does not carry keeps its names and is bound to nothing, the uuid
// the template gave it cleared; an input proposal the consumer accepts binds it to the project element chosen.
describe('tx.lifecycle.apply (ssd) - inputs from IEDs not carried', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// S1's input names the XCBR 1 of P2, which the project holds
		"the input from P2 proposed, inputProposals 'all' → bound to the project P2's XCBR 1, names and uuid":
			{
				sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
				targetXml: projectHoldingP2Xml,
				inputProposals: 'all',
				decisions: {},
				expectedNames: { 'carried-ied': undefined },
				expectedQueries: [
					'/default:SCL/default:IED[@name="S1"]//default:ExtRef[@iedName="P2"][@ldInst="LD1"][@lnClass="XCBR"][@lnInst="1"][@lnUuid="60000000-0000-4000-8000-000000000003"]',
				],
			},
		// S1's input names the XCBR 1 of P2, which the project holds
		'the input from P2 proposed, the map choosing its candidate → bound to the project P2s XCBR 1':
			{
				sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
				targetXml: projectHoldingP2Xml,
				inputProposals: new Map([['input-from-p2', { tagName: 'LN', id: 'project-p2-xcbr' }]]),
				decisions: {},
				expectedNames: { 'carried-ied': undefined },
				expectedQueries: [
					'/default:SCL/default:IED[@name="S1"]//default:ExtRef[@iedName="P2"][@lnUuid="60000000-0000-4000-8000-000000000003"]',
				],
			},
		// S1's input names the XCBR 1 of P2, which the project holds
		'the input from P2 proposed, no proposal taken → its names kept, bound to nothing': {
			sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
			targetXml: projectHoldingP2Xml,
			decisions: {},
			expectedNames: { 'carried-ied': undefined },
			expectedQueries: [
				'/default:SCL/default:IED[@name="S1"]//default:ExtRef[@iedName="P2"][@lnClass="XCBR"][@lnInst="1"][not(@lnUuid)]',
			],
		},
		// Q02 placed alone: S2's input names S1's XCBR 1 by its uuid in the template, S1 is not carried
		'an input naming by uuid an IED the template holds but the placement does not carry → its names kept, its uuid cleared':
			{
				sourceXml: twoBayTemplateWhoseSecondIedSubscribesToTheFirstXml,
				targetXml: emptyProjectXml,
				decisions: {},
				expectedNames: { 'carried-ied': undefined },
				expectedQueries: [
					'/default:SCL[count(default:IED)=1]/default:IED[@name="S2"]//default:ExtRef[@iedName="S1"][@lnClass="XCBR"][not(@lnUuid)]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: reportThenApply })
})

// A carried IED the consumer skips is not placed. What is bound to it waits for it (skipping it alone is refused);
// a specification naming it (sIedName) is a trace of the specification and keeps its value.
describe('tx.lifecycle.apply (ssd) - a carried IED skipped', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// the bay's LNode is bound to the PTOC 1 of S1
		'S1 skipped, the bay bound to it accepted → refused DECISION_DEPENDENCY_SKIPPED, nothing written':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: emptyProjectXml,
				decisions: { 'carried-ied': 'skip' },
				expectedNames: { 'carried-ied': undefined },
				expectedRefusal: {
					key: 'DECISION_DEPENDENCY_SKIPPED',
					meta: { groupId: expect.any(String), dependencyId: expect.any(String) },
				},
				unexpectedQueries: ['//default:IED', '//default:Bay'],
			},
		// the bay's LNode is bound to the PTOC 1 of S1
		'S1 skipped with the bay → neither written': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: emptyProjectXml,
			decisions: { 'carried-ied': 'skip', 'source-bay': 'skip' },
			expectedNames: { 'carried-ied': undefined },
			unexpectedQueries: ['//default:IED', '//default:Bay', '//default:Communication'],
		},
		// the bay's LNode is unassigned, only specified on S1 (sIedName S1)
		'S1 skipped, an LNode only specified on it → the LNode written, its sIedName kept S1, no IED, no connection':
			{
				sourceXml: aBayTemplateWhoseLnodeIsOnlySpecifiedOnAnIedXml,
				targetXml: emptyProjectXml,
				decisions: { 'carried-ied': 'skip' },
				expectedNames: { 'carried-ied': undefined },
				expectedQueries: [
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="None"]//v2019C1:LNodeSpecNaming[@sIedName="S1"]',
				],
				unexpectedQueries: ['//default:IED', '//default:Communication'],
			},
	}

	runSclTestCases.withExport({ testCases, act: reportThenApply })
})
