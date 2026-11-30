import aBayTemplateCarryingOneSpecificationIedXml from '../report/query/fixtures/a-bay-template-carrying-one-specification-ied.xml?raw'
import aBayTemplateCarryingTwoIedsOnOneSubnetworkXml from '../report/query/fixtures/a-bay-template-carrying-two-ieds-on-one-subnetwork.xml?raw'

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

const emptyProjectXml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<!-- no Communication, no IED -->
	</SCL>
`

// the bay template placed once already: Q01 bound to its copy S1, connected on W01
const projectHoldingOnePlacementXml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Header id="project" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level">
				<Bay name="Q01" uuid="70000000-0000-4000-8000-000000000001" templateUuid="40000000-0000-4000-8000-000000000001" ${id}="project-bay">
					<LNode iedName="S1" ldInst="LD1" prefix="" lnClass="PTOC" lnInst="1" lnType="PTOC_T" lnUuid="70000000-0000-4000-8000-000000000011" uuid="70000000-0000-4000-8000-000000000002" templateUuid="40000000-0000-4000-8000-000000000002" ${id}="project-lnode"/>
				</Bay>
			</VoltageLevel>
		</Substation>
		<Communication ${id}="project-communication">
			<SubNetwork name="W01" ${id}="project-sub-network">
				<ConnectedAP iedName="S1" apName="AP1" apUuid="70000000-0000-4000-8000-000000000021" ${id}="project-connected-ap"/>
			</SubNetwork>
		</Communication>
		<IED name="S1" uuid="70000000-0000-4000-8000-000000000020" templateUuid="40000000-0000-4000-8000-000000000020" ${id}="project-s1">
			<AccessPoint name="AP1" uuid="70000000-0000-4000-8000-000000000021" templateUuid="40000000-0000-4000-8000-000000000021" ${id}="project-access-point">
				<Server ${id}="project-server">
					<Authentication ${id}="project-authentication"/>
					<LDevice inst="LD1" uuid="70000000-0000-4000-8000-000000000022" templateUuid="40000000-0000-4000-8000-000000000022" ${id}="project-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="70000000-0000-4000-8000-000000000023" templateUuid="40000000-0000-4000-8000-000000000023" ${id}="project-lln0"/>
						<LN lnClass="PTOC" inst="1" prefix="" lnType="PTOC_T" uuid="70000000-0000-4000-8000-000000000011" templateUuid="40000000-0000-4000-8000-000000000011" ${id}="project-ptoc"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

type PlacedCase = SclTest.BaseXmlTestCase & {
	sourceFileName: string
	expected: { placedIeds: number }
}

// Applying the report of a substation template placed for the first time places the IEDs it carries with it: each a
// new IED (a uuid of its own, the template element's as its lineage), the LNodes bound to it bound to the copy, its
// connections under one SubNetwork per name, the file it came from recorded with the file's type.
describe('tx.lifecycle.apply (ssd) - the IEDs a substation template carries are placed', () => {
	const testCases: SclTest.TestCases<PlacedCase> = {
		// the bay's LNode is bound to the PTOC 1 of the specification IED S1, connected on W01
		'a bay template carrying one specification IED, empty project → S1 placed new, the bay LNode bound to its copy, its connection on W01, the SSD recorded':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: emptyProjectXml,
				sourceFileName: 'Q01.ssd',
				expected: { placedIeds: 1 },
				expectedQueries: [
					'/default:SCL[count(default:IED)=1]/default:IED[@name="S1"][@templateUuid="40000000-0000-4000-8000-000000000020"][@uuid][not(@uuid="40000000-0000-4000-8000-000000000020")]',
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="S1"][@lnUuid=/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PTOC"]/@uuid]',
					'/default:SCL/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@name="W01"]/default:ConnectedAP[@iedName="S1"][@apName="AP1"][@apUuid=/default:SCL/default:IED[@name="S1"]/default:AccessPoint/@uuid]',
					'/default:SCL/default:IED[@name="S1"]/default:IEDSourceFiles/default:SclFileReference[@fileType="SSD"][@fileName="Q01.ssd"]',
					'//default:Header/default:SourceFiles/default:SclFileReference[@fileType="SSD"][@fileName="Q01.ssd"]',
				],
			},
		// the project holds a first placement of the same template: Q01 bound to its copy S1
		'the bay template placed a second time → a second copy S1_1, the new bay bound to it, the first left bound to S1':
			{
				sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
				targetXml: projectHoldingOnePlacementXml,
				sourceFileName: 'Q01.ssd',
				expected: { placedIeds: 1 },
				expectedQueries: [
					'/default:SCL[count(default:IED)=2]/default:IED[@name="S1_1"][@templateUuid="40000000-0000-4000-8000-000000000020"]',
					'//default:Bay[@name="Q01"]/default:LNode[@iedName="S1"][@lnUuid=/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PTOC"]/@uuid]',
					'//default:Bay[@name="Q01_1"]/default:LNode[@iedName="S1_1"][@lnUuid=/default:SCL/default:IED[@name="S1_1"]//default:LN[@lnClass="PTOC"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W01"][count(default:ConnectedAP)=2]/default:ConnectedAP[@iedName="S1_1"]',
				],
			},
		// S1 and S2 both connected on W01; the project has no Communication: each IED's group lists it as a companion
		'two carried IEDs on one subnetwork, no Communication in the project → one Communication, one W01 holding both connections':
			{
				sourceXml: aBayTemplateCarryingTwoIedsOnOneSubnetworkXml,
				targetXml: emptyProjectXml,
				sourceFileName: 'Q01.ssd',
				expected: { placedIeds: 2 },
				expectedQueries: [
					'/default:SCL[count(default:Communication)=1]/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@name="W01"][count(default:ConnectedAP)=2]',
					'//default:SubNetwork/default:ConnectedAP[@iedName="S1"][@apUuid=/default:SCL/default:IED[@name="S1"]/default:AccessPoint/@uuid]',
					'//default:SubNetwork/default:ConnectedAP[@iedName="S2"][@apUuid=/default:SCL/default:IED[@name="S2"]/default:AccessPoint/@uuid]',
				],
			},
		// the same template read from an SCD file
		'the bay template read from an SCD → the SCD recorded on the document and on the IED': {
			sourceXml: aBayTemplateCarryingOneSpecificationIedXml,
			targetXml: emptyProjectXml,
			sourceFileName: 'Q01.scd',
			expected: { placedIeds: 1 },
			expectedQueries: [
				'/default:SCL/default:IED[@name="S1"]/default:IEDSourceFiles/default:SclFileReference[@fileType="SCD"][@fileName="Q01.scd"]',
				'//default:Header/default:SourceFiles/default:SclFileReference[@fileType="SCD"][@fileName="Q01.scd"]',
			],
			unexpectedQueries: ['//default:SclFileReference[@fileType="SSD"]'],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<PlacedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], testCase.sourceFileName, { type: 'text/xml' }),
			{ useCustomRecordsIds: true },
		)
		const sourceQuery = project.openDocument(imported.documentId).query
		const lifecycle = {
			verb: 'ssd',
			sourceQuery,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const result = await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({ ...lifecycle, report })
		})
		const placedIeds = 'ieds' in result.instances ? result.instances.ieds.length : 0
		expect({ placedIeds }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
