import aBayTemplateCarryingOneSpecificationIedXml from '../report/query/fixtures/a-bay-template-carrying-one-specification-ied.xml?raw'
import aBayTemplateCarryingTwoIedsOnOneSubnetworkXml from '../report/query/fixtures/a-bay-template-carrying-two-ieds-on-one-subnetwork.xml?raw'
import aBayTemplateCarryingS1AndS11Xml from './fixtures/a-bay-template-carrying-s1-and-s1-1.xml?raw'
import aBayTemplateWhoseCarriedIedNamesAnotherByNamesOnlyXml from './fixtures/a-bay-template-whose-carried-ied-names-another-by-names-only.xml?raw'
import aBayTemplateWhoseCarriedIedsNameEachOtherAndThemselvesXml from './fixtures/a-bay-template-whose-carried-ieds-name-each-other-and-themselves.xml?raw'
import vendorIcdXml from './fixtures/icd-p1-of-the-2007-b-4-edition-on-w1-with-its-own-subnetwork-settings.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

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

// the project holds Q1, whose input names an IED S1 the project does not hold: an expected signal, bound to nothing
const projectWaitingForS1Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="Q1" uuid="62000000-0000-4000-8000-000000000001" ${id}="project-q1">
			<AccessPoint name="AP1" ${id}="project-q1-access-point">
				<Server ${id}="project-q1-server">
					<Authentication ${id}="project-q1-authentication"/>
					<LDevice inst="LD1" ${id}="project-q1-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="62000000-0000-4000-8000-000000000002" ${id}="project-q1-lln0">
							<Inputs ${id}="project-q1-inputs">
								<ExtRef iedName="S1" ldInst="LD1" prefix="" lnClass="PTOC" lnInst="1" doName="Beh" daName="stVal" ${id}="project-input-from-s1"/>
							</Inputs>
						</LN0>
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

// Each carried IED is written under the name it claims, its copy never renamed after: a name chosen as another carried
// IED's template name, or names swapped among them, land as chosen; nothing of the project follows a name the copy
// never had.
describe('tx.lifecycle.apply (ssd) - the carried IEDs written under their final names', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// S1 and S1_1 carried, both bound from Q01 and on W01; the project holds an IED S1
		'S1 chosen S1_1 while S1_1 is chosen X, collisions refuse → S1 written S1_1, S1_1 written X': {
			sourceXml: aBayTemplateCarryingS1AndS11Xml,
			targetXml: projectHoldingS1Xml,
			collisions: 'refuse',
			decisions: {
				'first-ied': { action: 'accept', values: { name: 'S1_1' } },
				'second-ied': { action: 'accept', values: { name: 'X' } },
			},
			expectedNames: { 'first-ied': { taken: 'S1', proposal: 'S1_2' }, 'second-ied': undefined },
			expectedQueries: [
				'/default:SCL[count(default:IED)=3]/default:IED[@name="S1_1"][@templateUuid="93000000-0000-4000-8000-000000000020"]',
				'/default:SCL/default:IED[@name="X"][@templateUuid="93000000-0000-4000-8000-000000000040"]',
			],
		},
		// S1 and P1 carried; P1's input and a value name S1, each names itself in a value, specified-lnode is specified on S1
		'S1 chosen Y and P1 chosen S1, empty project → what named S1 names Y, each object reference value moved once':
			{
				sourceXml: aBayTemplateWhoseCarriedIedsNameEachOtherAndThemselvesXml,
				targetXml: emptyProjectXml,
				decisions: {
					's1-ied': { action: 'accept', values: { name: 'Y' } },
					'p1-ied': { action: 'accept', values: { name: 'S1' } },
				},
				expectedNames: { 's1-ied': undefined, 'p1-ied': undefined },
				expectedQueries: [
					'/default:SCL[count(default:IED)=2]/default:IED[@name="Y"][@templateUuid="a1000000-0000-4000-8000-000000000010"]',
					'/default:SCL/default:IED[@name="S1"][@templateUuid="a1000000-0000-4000-8000-000000000030"]//default:ExtRef[@iedName="Y"]',
					'/default:SCL/default:IED[@name="S1"]//default:DAI[@name="setSrcRef"]/default:Val[text()="YLD1/PTOC1.Beh"]',
					'/default:SCL/default:IED[@name="Y"]//default:DAI[@name="setSrcRef"]/default:Val[text()="YLD1/LLN0.Beh"]',
					'//default:Bay[@name="Q01"]/default:LNode[@lnInst="2"]//v2019C1:LNodeSpecNaming[@sIedName="Y"]',
					'/default:SCL/default:IED[@name="S1"]//default:DOI[@name="InRef2"]/default:DAI/default:Val[text()="S1LD1/GGIO1.InRef1"]',
				],
				unexpectedQueries: [
					'//default:Val[text()="YLD1/GGIO1.InRef1"]',
					'//default:Val[starts-with(text(), "P1LD1")]',
				],
			},
		// Q1 of the project waits for an S1 it does not hold; the template's S1 is placed under the name X
		'S1 chosen X beside a project input waiting for an S1 → the project input keeps naming S1, bound to nothing':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectWaitingForS1Xml,
				decisions: { 'carried-ied': { action: 'accept', values: { name: 'X' } } },
				expectedNames: { 'carried-ied': undefined },
				expectedQueries: [
					'/default:SCL/default:IED[@name="X"]',
					'/default:SCL/default:IED[@name="Q1"]//default:ExtRef[@iedName="S1"][not(@lnUuid)]',
				],
			},
		// P1's input names S1 by its names only (a device S1 does not hold); the project holds an IED S1
		'a carried input naming a numbered carried IED by its names only → it names the number': {
			sourceXml: aBayTemplateWhoseCarriedIedNamesAnotherByNamesOnlyXml,
			targetXml: projectHoldingS1Xml,
			decisions: {},
			expectedNames: { 's1-ied': undefined, 'p1-ied': undefined },
			expectedQueries: [
				'/default:SCL/default:IED[@name="P1"]//default:ExtRef[@iedName="S1_1"][@ldInst="LD9"][not(@lnUuid)]',
				'/default:SCL/default:IED[@name="S1_1"][@templateUuid="b1000000-0000-4000-8000-000000000010"]',
			],
		},
		// the bay's LNode is bound to the PTOC 1 of S1; the project holds an IED S1
		'collisions refuse, S1 accepted with no name → refused IED_NAME_TAKEN, nothing written': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: projectHoldingS1Xml,
			collisions: 'refuse',
			decisions: {},
			expectedNames: { 'carried-ied': { taken: 'S1', proposal: 'S1_1' } },
			expectedRefusal: { key: 'IED_NAME_TAKEN', meta: { name: 'S1' } },
			expectedQueries: ['/default:SCL[count(default:IED)=1]'],
			unexpectedQueries: ['//default:Bay'],
		},
		// S1 and S2 carried, both bound from Q01 and on W01; the consumer names both X
		'S1 and S2 both chosen X → refused IED_NAME_TAKEN before anything is written, neither numbered':
			{
				sourceXml: aBayTemplateCarryingTwoIedsOnOneSubnetworkXml,
				targetXml: emptyProjectXml,
				decisions: {
					'first-ied': { action: 'accept', values: { name: 'X' } },
					'second-ied': { action: 'accept', values: { name: 'X' } },
				},
				expectedNames: { 'first-ied': undefined, 'second-ied': undefined },
				expectedRefusal: { key: 'IED_NAME_TAKEN', meta: { name: 'X' } },
				unexpectedQueries: ['//default:IED', '//default:Bay'],
			},
		// the bay's LNode is bound to the PTOC 1 of S1; the consumer leaves the bay out, keeps S1
		'the bay skipped, S1 accepted → S1 placed alone, its connection with it': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: emptyProjectXml,
			decisions: { 'source-bay': 'skip' },
			expectedNames: { 'carried-ied': undefined },
			expectedQueries: [
				'/default:SCL[count(default:IED)=1]/default:IED[@name="S1"][@templateUuid="40000000-0000-4000-8000-000000000020"]',
				'//default:SubNetwork[@name="W01"]/default:ConnectedAP[@iedName="S1"]',
			],
			unexpectedQueries: ['//default:Bay'],
		},
	}

	runSclTestCases.withExport({ testCases, act: reportThenApply })
})

// the project waits for a TEMPLATE it does not hold: Q1's input names it, bound to nothing
const projectWaitingForTemplateXml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<IED name="Q1" uuid="63000000-0000-4000-8000-000000000001" ${id}="project-q1">
			<AccessPoint name="AP1" ${id}="project-q1-access-point">
				<Server ${id}="project-q1-server">
					<Authentication ${id}="project-q1-authentication"/>
					<LDevice inst="LD1" ${id}="project-q1-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="63000000-0000-4000-8000-000000000002" ${id}="project-q1-lln0">
							<Inputs ${id}="project-q1-inputs">
								<ExtRef iedName="TEMPLATE" ldInst="LD0" prefix="" lnClass="LLN0" lnInst="" doName="Beh" daName="stVal" ${id}="project-input-from-template"/>
							</Inputs>
						</LN0>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

type IedVerbCase = SclTest.BaseXmlTestCase & { chosenName: string }

// An IED placed alone is written under the name it takes too: a project input naming its template name, bound to
// nothing, is not moved onto it.
describe('tx.lifecycle.apply (ied) - an IED placed under a chosen name', () => {
	const testCases: SclTest.TestCases<IedVerbCase> = {
		// vendorIcdXml: IED TEMPLATE on W1; the project waits for an IED TEMPLATE it does not hold
		'the ICD placed as BAY1_P1 beside a project input waiting for TEMPLATE → the input keeps naming TEMPLATE, bound to nothing':
			{
				sourceXml: vendorIcdXml,
				targetXml: projectWaitingForTemplateXml,
				chosenName: 'BAY1_P1',
				expectedQueries: [
					'/default:SCL[count(default:IED)=2]/default:IED[@name="BAY1_P1"]',
					'/default:SCL/default:IED[@name="Q1"]//default:ExtRef[@iedName="TEMPLATE"][not(@lnUuid)]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<IedVerbCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
			collisions: 'refuse',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const [iedGroup] = report.instances.flatMap((instance) => instance.groups)
		if (!iedGroup) throw new Error('the report lists no IED group')
		const decision = { action: 'accept', values: { name: testCase.chosenName } } as const
		await target.transaction(async function applyIed(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: new Map([[iedGroup.id, decision]]) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// the project (an SCD) holds an IED S1, the name the template's IED takes there numbered
const projectSclHoldingS1Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" fileType="SCD" uuid="64000000-0000-4000-8000-000000000001" version="1" revision="A" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="S1" uuid="64000000-0000-4000-8000-000000000011" ${id}="project-s1">
			<AccessPoint name="AP1" uuid="64000000-0000-4000-8000-000000000012" ${id}="project-s1-access-point"/>
		</IED>
	</SCL>
`

// A carried IED's connection named by names only (written so through the API, the import gives it the uuid) is written naming the copy from the start: the IED of the project
// holding the template's name never records a file for it.
describe('tx.lifecycle.apply (ssd) - a carried connection named by names only', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the bay's LNode is bound to the PTOC 1 of S1, its connection on W01 stripped of its uuid; the project holds S1
		'S1 carried beside the project S1 → its connection names S1_1, the project S1 records no file':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectSclHoldingS1Xml,
				expectedQueries: [
					'//default:SubNetwork[@name="W01"]/default:ConnectedAP[@iedName="S1_1"][@apUuid=/default:SCL/default:IED[@name="S1_1"]/default:AccessPoint/@uuid]',
					'/default:SCL/default:IED[@name="S1_1"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="64000000-0000-4000-8000-000000000001"]',
					'/default:SCL/default:IED[@name="S1"][@uuid="64000000-0000-4000-8000-000000000011"][not(default:MinRequestedSCDFiles)]',
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await source.transaction(async function nameByNamesOnly(tx) {
			const connections = await tx.getRecordsByTagName('ConnectedAP')
			for (const connection of connections) {
				await tx.update(
					{ tagName: 'ConnectedAP', id: connection.id },
					{ attributes: { apUuid: undefined } },
				)
			}
		})
		const lifecycle = {
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		await target.transaction(async function applySsd(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
